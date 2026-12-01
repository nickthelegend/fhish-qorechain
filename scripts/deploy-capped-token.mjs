// Replace only ConfidentialQOR. Resume a broadcast from its public transaction hash.
import fs from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { accountKeys } from "../packages/node/src/deploy.mjs";
import { clients, loadDeployment } from "../packages/node/src/lib.mjs";
const { encodeDeployData, keccak256 } = createRequire(new URL("../packages/node/package.json",import.meta.url))("viem");
const sourceCommit = execFileSync("git",["rev-parse","68bef23"],{encoding:"utf8"}).trim();
const d = loadDeployment("diana"), name = "ConfidentialQOR";
const a = JSON.parse(fs.readFileSync("packages/contracts/out/"+name+".sol/"+name+".json"));
for (const [file, info] of Object.entries(a.metadata.sources)) {
  for (const revision of ["HEAD",sourceCommit]) assert.equal(keccak256(execFileSync("git",["show",revision+":packages/contracts/"+file])),info.keccak256);
}
const { pub,wallet,account }=clients("diana",accountKeys("diana").deployer);
assert.equal(await pub.getChainId(),9800);
assert.equal(account.address.toLowerCase(),d.deployer.toLowerCase());
const args=[d.executor,d.oracle],data=encodeDeployData({abi:a.abi,bytecode:a.bytecode.object,args});
const path=".data/diana/capped-token.tx";
let hash=d.txs[name].sourceCommit===sourceCommit ? d.txs[name].hash : fs.existsSync(path) ? fs.readFileSync(path,"utf8").trim() : null;
if (!hash) {
  const qor=JSON.parse(fs.readFileSync("deployments/diana-accounts.json")).deployer.qor1;
  const window=await fetch("https://api-testnet.qore.host/qorechain/pqc/v1/evm_window/"+qor).then(r=>r.json());
  assert.ok(window.live && !window.native_only && !(window.allowed_targets??[]).length,"Deployer needs an unscoped creation window");
  const gasPrice=await pub.getGasPrice();
  assert.ok(gasPrice<=150000000000n);
  const gas=(await pub.estimateGas({account,data,gasPrice}))*12n/10n+5000n;
  assert.ok(gas<2000000n);
  const nonce=await pub.getTransactionCount({address:account.address,blockTag:"pending"});
  const signed=await wallet.signTransaction({data,gas,gasPrice,type:"legacy",nonce});
  hash=keccak256(signed);
  fs.writeFileSync(path,hash,{flag:"wx",mode:0o600});
  assert.equal(await wallet.sendRawTransaction({serializedTransaction:signed}),hash);
}
const receipt=await pub.waitForTransactionReceipt({hash,timeout:90000}), address=receipt.contractAddress;
assert.equal(receipt.status,"success");
const tx=await pub.getTransaction({hash});
assert.equal(tx.input,data);
assert.equal(tx.from.toLowerCase(),account.address.toLowerCase());
const runtime=await pub.getCode({address});
const template=Buffer.from(a.deployedBytecode.object.slice(2),"hex");
for(const refs of Object.values(a.deployedBytecode.immutableReferences)) for(const {start,length} of refs){
  assert.equal(length,32);
  Buffer.from(d.oracle.slice(2).padStart(64,"0"),"hex").copy(template,start);
}
assert.equal("0x"+template.toString("hex"),runtime);
for(const [functionName,expected] of [["oracle",d.oracle],["fhishExecutor",d.executor]])assert.equal((await pub.readContract({address,abi:a.abi,functionName})).toLowerCase(),expected.toLowerCase());
const query=new URLSearchParams({query:"ethereum_tx.ethereumTxHash='"+hash+"'"});
const native=(await fetch("https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?"+query).then(r=>r.json())).tx_responses[0];
assert.equal(native.code,0);
assert.equal(Number(native.height),Number(receipt.blockNumber));
if (d.token.toLowerCase()!==address.toLowerCase()) {
  d.legacyToken=d.token;
  d.token=address.toLowerCase();
  d.txs[name]={contract:name,address:d.token,hash,block:Number(receipt.blockNumber),gasUsed:String(receipt.gasUsed),effectiveGasPriceWei:String(receipt.effectiveGasPrice),runtimeCodeHash:keccak256(runtime),sender:account.address,nativeHash:native.txhash,explorer:"https://explore.qore.network/tx/"+native.txhash,creationBytecodeHash:keccak256(a.bytecode.object),constructorArguments:args,sourceCommit};
  fs.writeFileSync("deployments/diana.json.tmp",JSON.stringify(d,null,2)+"\n");fs.renameSync("deployments/diana.json.tmp","deployments/diana.json");
}
console.log("Matched creation input and every runtime byte",address,hash);
