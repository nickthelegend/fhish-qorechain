// MIT · Copyright (c) 2026 Nivesh Gajengi
// Resume the demonstration on the verified Diana token. Local state contains the private test amount.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomInt} from "node:crypto";
import {createRequire} from "node:module";
import {accountKeys} from "../../packages/node/src/deploy.mjs";
import {ROOT, clients, readSecret} from "../../packages/node/src/lib.mjs";
import {encrypt, attestInput, fetchProofKeys, verifyInput, mined, waitForResult, openDelivery} from "../../packages/sdk/src/node.js";

const require = createRequire(new URL("../../packages/sdk/package.json",import.meta.url));
const {parseAbi, encodeFunctionData, keccak256} = require("viem");
const {sealKeysFromSeed} = require("@qorechain/qoreseal");
const tokenAbi = parseAbi(["function mint(address,bytes32,bytes)", "function confidentialTransfer(address,bytes32,bytes) returns (bytes32)", "function confidentialBalanceOf(address) view returns (bytes32)"]);
const oracleAbi = parseAbi(["function requestUserDecryption(bytes32) returns (uint256)"]);
const gateway = "https://fhish-api.201-18-198-162.sslip.io";

async function run() {
  const manifest = path.join(ROOT,"deployments/diana.json");
  const dep = JSON.parse(fs.readFileSync(manifest));
  const target = dep.compat.ERC7984MintableBurnable;
  const token = target.address, keys = accountKeys("diana");
  const issuer = clients("diana",keys.deployer), reader = clients("diana",keys.bob), {pub} = issuer;
  assert.equal(await pub.getChainId(),9800);
  assert.equal(keccak256(await pub.getCode({address:token})),target.runtimeCodeHash);
  const journal = path.join(ROOT,".data/diana/compat-payment-"+token+".json");
  const s = fs.existsSync(journal) ? JSON.parse(fs.readFileSync(journal)) : {amount:randomInt(1,1000000),transactions:{}};
  const save = () => {
    fs.writeFileSync(journal+".tmp",JSON.stringify(s),{mode:0o600});
    fs.renameSync(journal+".tmp",journal);
  };
  const balance = blockNumber=>pub.readContract({address:token,abi:tokenAbi,functionName:"confidentialBalanceOf",args:[reader.account.address],blockNumber});
  if (!s.transactions.transfer) assert.equal(BigInt(await balance()),0n,"Expected a fresh recipient balance");
  async function submit(label,actor,to,makeData) {
    let row = s.transactions[label];
    if (!row) {
      const data = await makeData();
      const gasPrice = await pub.getGasPrice();
      assert.ok(gasPrice <= 150000000000n);
      const gas = (await pub.estimateGas({account:actor.account,to,data,gasPrice}))*12n/10n+5000n;
      assert.ok(gas < 4500000n);
      row = s.transactions[label] = {to,data,gas:String(gas),gasPrice:String(gasPrice),
        nonce:await pub.getTransactionCount({address:actor.account.address,blockTag:"pending"})};
      save();
    }
    assert.equal(to,row.to);
    const signed = await actor.wallet.signTransaction({type:"legacy",to,data:row.data,gas:BigInt(row.gas),gasPrice:BigInt(row.gasPrice),nonce:row.nonce});
    const hash = keccak256(signed);
    if (!await pub.request({method:"eth_getTransactionByHash",params:[hash]})) {
      assert.equal(await actor.wallet.sendRawTransaction({serializedTransaction:signed}),hash);
    }
    return mined(pub,hash);
  }
  async function amountData(fn,recipient,value) {
    const input = {app:token,user:issuer.account.address,ty:5};
    const {publicKey,crsBytes} = await fetchProofKeys(gateway,dep);
    const context = {...input,chainId:dep.chainId,executor:dep.executor};
    const att = await attestInput(gateway,{...input,list:await encrypt(publicKey,value,{crsBytes,context})});
    assert.ok(await verifyInput(pub,dep.executor,input,att));
    return encodeFunctionData({abi:tokenAbi,functionName:fn,args:[recipient,att.handle,att.proof]});
  }
  const mint = await submit("mint",issuer,token,()=>amountData("mint",issuer.account.address,2n*BigInt(s.amount)));
  const transfer = await submit("transfer",issuer,token,()=>amountData("confidentialTransfer",reader.account.address,BigInt(s.amount)));
  const handle = await balance(transfer.blockNumber);
  const claim = await waitForResult({pub,deployment:dep,relayer:gateway,handle,timeoutMs:300000});
  const receipt = await submit("opening",reader,dep.oracle,()=>encodeFunctionData({abi:oracleAbi,functionName:"requestUserDecryption",args:[handle]}));
  const sealKeys = sealKeysFromSeed(Buffer.from(readSecret(path.join(ROOT,".data/diana/keys/accounts/user_bob.kem.seed")),"hex"));
  const delivery = await openDelivery({pub,wallet:reader.wallet,deployment:dep,relayer:gateway,handle,sealKeys,receipt,nodeUrls:[0,1,2].map(i=>gateway+"/node"+i)});
  assert.equal(delivery.value,BigInt(s.amount));
  const proof = {mint:mint.transactionHash,transfer:transfer.transactionHash,openRequest:receipt.transactionHash,
    recipientHandle:handle,batchId:claim.batchId,signingNodes:delivery.nodes,privateAmountMatched:true};
  proof.receipts = {};
  for (const [label, minedReceipt] of Object.entries({mint,transfer,openRequest:receipt})) {
    const query = new URLSearchParams({query:"ethereum_tx.ethereumTxHash='"+minedReceipt.transactionHash+"'"});
    const native = (await fetch("https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?"+query).then(r=>r.json())).tx_responses?.[0];
    assert.ok(native && Number(native.code) === 0 && BigInt(native.height) === minedReceipt.blockNumber);
    proof.receipts[label] = {block:Number(native.height),nativeHash:native.txhash,explorer:"https://explore.qore.network/tx/"+native.txhash};
  }
  const latest = JSON.parse(fs.readFileSync(manifest));
  assert.equal(latest.compat.ERC7984MintableBurnable.address,token);
  latest.compat.payment = proof;
  const temp = manifest+"."+process.pid+".tmp";
  fs.writeFileSync(temp,JSON.stringify(latest,null,2)+"\n",{flag:"wx"});
  fs.renameSync(temp,manifest);
  console.log(JSON.stringify(proof));
}
run().catch(e=>{
  console.error(String(e.shortMessage ?? e.message).replace(/(?:0x)?[a-fA-F0-9]{64,}/g,"[bytes]").slice(0,460));
  process.exitCode=1;
});
