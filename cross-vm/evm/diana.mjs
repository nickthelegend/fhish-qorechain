// Run from cross-vm/evm. The Node process reads the funded signer from the operator environment.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import {parseAbi, keccak256, decodeErrorResult, parseEventLogs} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {viemClients, mined} from "@fhish/sdk";
import {networks} from "@fhish/solidity";

const receiptBook = "qor1xjayq5ev55tkzpml9klxwyshr7gdrha0nurha9jhm0f0gdckksgs3gltw8";
const rest = "https://api-testnet.qore.host";
const read = async url => {
  const res = await fetch(url);
  if (!res.ok) throw Error("HTTP "+res.status+" for "+url);
  return res.json();
};
const query = async msg => (await read(rest+"/cosmwasm/wasm/v1/contract/"+receiptBook+"/smart/"+encodeURIComponent(Buffer.from(JSON.stringify(msg)).toString("base64")))).data;
const proofFile = "../diana.json";
const save = p => fs.writeFileSync(proofFile,JSON.stringify(p,(_,v)=>typeof v==="bigint"?String(v):v,2)+"\n");
const scoreAbi = parseAbi(["function applications(uint256) view returns(address,bytes32,bytes32,bool,bool)"]);
const oracleAbi = parseAbi(["function receipts(uint256) view returns(bytes32,uint64,bytes32,uint64,uint64,uint256,uint64,bytes32)"]);

function nativeSender(gate) {
  return execFileSync("python3",["-c",'import sys;sys.path.insert(0,"..");from proposal import qor;print(qor(bytes.fromhex(sys.argv[1][2:])))',gate],{encoding:"utf8"}).trim();
}

async function verify(p) {
  const {pub} = viemClients({chainId:9800,account:p.applicant});
  const args = [BigInt(p.application)];
  const [deployed, recorded, code, application, verdict, native] = await Promise.all([
    pub.getTransactionReceipt({hash:p.deployment}), pub.getTransactionReceipt({hash:p.recordTx}),
    pub.getCode({address:p.gate}), pub.readContract({address:p.model,abi:scoreAbi,functionName:"applications",args}),
    pub.readContract({address:networks.diana.oracle,abi:oracleAbi,functionName:"receipts",args}),
    query({receipt:{id:p.nativeReceipt.id}}),
  ]);
  assert.equal(deployed.status,"success");
  assert.equal(deployed.contractAddress.toLowerCase(),p.gate.toLowerCase());
  assert.equal(keccak256(code),p.runtimeHash);
  assert.equal(recorded.status,"success");
  assert.equal(recorded.to.toLowerCase(),p.gate.toLowerCase());
  const events = parseEventLogs({abi:parseAbi(["event Crossed(bool payout, bytes reply)"]),logs:recorded.logs});
  assert.ok(events.some(e=>e.address.toLowerCase()===p.gate.toLowerCase() && e.args.payout===false && e.args.reply!=="0x"));
  assert.ok(application[3] && application[4]);
  assert.equal(application[0].toLowerCase(),p.applicant.toLowerCase());
  assert.equal(application[2],p.decision);
  assert.equal(verdict[0],p.decision);
  assert.equal(verdict[1],1n);
  assert.equal(verdict[7],p.oracleReceiptHash);
  assert.equal(verdict[5],BigInt(p.signerBitmap));
  assert.ok(verdict[5].toString(2).replaceAll("0","").length>=2);
  assert.deepEqual(native,p.nativeReceipt);
  const sender = nativeSender(p.gate);
  assert.equal(native.sender,sender);
  assert.equal(native.height,Number(recorded.blockNumber));
  console.log("Verified threshold decision and Native receipt",native.id,"at block",native.height);
}
function refusal(error, abi) {
  const messages = [];
  for (let e = error; e; e = e.cause) {
    if (e.shortMessage) messages.push(e.shortMessage);
    if (e.details) messages.push(e.details);
    if (e.reason) messages.push(e.reason);
    let decoded = e.data;
    if (typeof decoded === "string" && decoded.startsWith("0x")) {
      try {decoded = decodeErrorResult({abi,data:decoded});} catch {continue;}
    }
    if (decoded?.errorName === "BridgeRefused" && decoded.args?.length) {
      const [reason] = decoded.args;
      try {messages.push(decodeErrorResult({abi:[],data:reason}).args.join(" "));}
      catch {messages.push(Buffer.from(reason.slice(2),"hex").toString("utf8"));}
    }
  }
  return [...new Set(messages)].join(" ").replace(/0x[a-f\d]{128,}/gi,"[bytes]");
}
async function main() {
  const phase=process.argv[2];
  if (phase==="verify") return verify(JSON.parse(fs.readFileSync(proofFile)));
  const account=privateKeyToAccount(process.env.FHISH_DEPLOYER_KEY);
  const {pub,wallet}=viemClients({account,chainId:9800});
  assert.equal(await pub.getChainId(),9800);
  const {abi,bytecode}=JSON.parse(fs.readFileSync("out/DecisionGate.sol/DecisionGate.json"));
  const fees={type:"legacy",gasPrice:await pub.getGasPrice()};
  const previous=fs.existsSync(proofFile)?JSON.parse(fs.readFileSync(proofFile)):null;
  if(phase==="deploy") {
    if(previous?.gate) {console.log("Recorded gate",previous.gate);return;}
    const {score,roles}=JSON.parse(fs.readFileSync("../../deployments/diana.json"));
    const target=execFileSync("python3",["../proposal.py"],{encoding:"utf8"}).trim();
    const application=1n;
    const model=await pub.readContract({address:score,abi:scoreAbi,functionName:"applications",args:[application]});
    assert.equal(model[0].toLowerCase(),roles.alice.toLowerCase());
    assert.ok(model[3] && model[4]);
    const oracle=await pub.readContract({address:networks.diana.oracle,abi:oracleAbi,functionName:"receipts",args:[application]});
    assert.equal(oracle[0],model[2]);assert.equal(oracle[1],1n);
    const rc=await mined(pub,await wallet.deployContract({abi,bytecode:bytecode.object,args:[score,application,roles.alice,target],...fees}));
    save({chainId:9800,model:score,applicant:roles.alice,application,decision:model[2],oracleReceiptHash:oracle[7],signerBitmap:oracle[5],
      target,gate:rc.contractAddress,deployment:rc.transactionHash,deploymentBlock:rc.blockNumber,runtimeHash:keccak256(await pub.getCode({address:rc.contractAddress}))});
    console.log("Deployed",rc.contractAddress);return;
  }
  if(phase!=="record" || !previous?.gate) throw Error("Run deploy first, then record with a scoped window");
  const p=previous, gate={address:p.gate,abi};
  const state=fn=>pub.readContract({...gate,functionName:fn});
  if(!p.recordTx) {
    assert.equal(await state("recorded"),false);
    p.before=await query({count:{}});
    const tx=await wallet.writeContract({...gate,functionName:"record",...fees});
    p.recordTx=tx;save(p);
  }
  const rc=await mined(pub,p.recordTx);
  p.recordBlock=Number(rc.blockNumber);
  p.after=await query({count:{}});
  const sender=nativeSender(p.gate);
  let record;
  for(let id=p.before.count+1;id<=p.after.count;id++) {
    const r=await query({receipt:{id}});
    const candidate=r.receipt??r;
    if(candidate.sender===sender && candidate.height===p.recordBlock && candidate.note==="Fhish threshold approval") {record=candidate;break;}
  }
  assert.ok(record,"missing Native receipt from the gate at the EVM transaction height");
  assert.equal(await state("recorded"),true);
  p.nativeReceipt=record;p.receiptBook=receiptBook;
  const params=await read(rest+"/qorechain/crossvm/v1/params");
  assert.ok(!params.bridge_allowed_targets.includes("cosmwasm:"+p.target));
  try { await pub.simulateContract({...gate,account,functionName:"release"}); throw Error("Unexpected release success"); }
  catch(e) {
    const message=refusal(e,abi);
    assert.match(message,/allowlist/i);
    p.payoutSimulation=message.trim().slice(0,650);
  }
  assert.equal(await state("released"),false);
  p.payoutStatus="BLOCKED by Diana governance for code upload and the pinned Native target";
  p.checkedAt=new Date().toISOString(); save(p);
  console.log("Verified Native receipt",record.id,"at block",p.recordBlock);
}
main().catch(error=>{console.error((error.shortMessage??error.message).replace(/(?:0x)?[a-f\d]{128,}/gi,"[bytes]").slice(0,700));process.exitCode=1;});
