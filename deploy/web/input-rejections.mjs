// Check the browser proof against the hosted verifier and the Diana token.
// Pass --broadcast to mine the two expected reverts from the funded demo accounts.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { inputProofDomain } from "../../packages/sdk/src/input-domain.js";
import { createRequire } from "node:module";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { abi, clients, loadDeployment, sha3hex } from "../../packages/node/src/lib.mjs";
import { attestInput, encrypt, fetchProofKeys, verifyInput } from "../../packages/sdk/src/node.js";

const require = createRequire(new URL("../../packages/node/package.json", import.meta.url));
const { decodeFunctionData, decodeAbiParameters, encodeFunctionData, encodeAbiParameters, keccak256, toFunctionSelector, toHex } = require("viem");
const file = process.argv[2];
const broadcast = process.argv.includes("--broadcast");
const original = JSON.parse(fs.readFileSync(file));
const record = structuredClone(original);
const dep = loadDeployment("diana");
const row = record.runs.find(r => r.recipientDeltaVerified && r.provenListHash);
assert.ok(row, "A confirmed browser payment and recipient opening are required");
const token = abi("ConfidentialQOR");
const gateway = record.origin + "/api/fhish";
const {alice, bob} = dep.roles;
const {pub} = clients("diana");
assert.equal(await pub.getChainId(), 9800);
assert.equal(record.token, dep.token);
if (dep.inputVerification) {
  const {policy, sha256, anchor, height} = dep.inputVerification;
  const bytes = fs.readFileSync(new URL("../../" + policy, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256);
  const parameters = JSON.parse(bytes);
  for (const field of ["chainId", "executor", "coprocessorKeyHash", "keySetId", "inputProofScheme", "inputKeyHash", "inputCrsHash"]) {
    assert.equal(parameters[field], dep[field]);
  }
  const response = await fetch("https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/" + anchor);
  assert.ok(response.ok, "Diana policy transaction unavailable");
  const {tx, tx_response:receipt} = await response.json();
  const accounts = JSON.parse(fs.readFileSync(new URL("../../deployments/diana-accounts.json", import.meta.url)));
  assert.equal(receipt.txhash, anchor);
  assert.equal(Number(receipt.height), height);
  assert.equal(receipt.code, 0);
  assert.equal(tx.body.memo, "fhish/input-verifier/v1 sha256 " + sha256);
  assert.equal(tx.body.messages[0].from_address, accounts.deployer.qor1);
  assert.ok(receipt.events.some(e => e.type === "pqc_hybrid_verify" && e.attributes.some(a => a.key === "status" && a.value === "verified")));
}
const {publicKey,crsBytes} = await fetchProofKeys(gateway, dep);
const context = {app:dep.token, user:alice, ty:5};
row.metadata=inputProofDomain({...context,chainId:dep.chainId,executor:dep.executor});
const proof = fs.readFileSync(file+".proven.bin");
assert.equal(keccak256(proof), row.provenListHash);
const tx = await pub.getTransaction({hash:row.paymentTx});
assert.equal(tx.to.toLowerCase(), dep.token);
assert.equal(tx.from.toLowerCase(), alice.toLowerCase());
const paid = decodeFunctionData({abi:token, data:tx.input});
assert.equal(paid.functionName,"confidentialTransfer");
assert.equal(paid.args[0].toLowerCase(), bob.toLowerCase());
assert.equal(paid.args[1], row.inputHandle);
const attestation = {handle:paid.args[1],proof:paid.args[2],ctDigest:row.inputDigest};
assert.ok(await verifyInput(pub, dep.executor, context, attestation));
for (const scheme of [undefined,"legacy","fhish-tfhe-zkv2-2"]) {
  const response = await fetch(gateway+"/input",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({...context,list:toHex(proof),scheme})});
  assert.equal(response.status,400);
  assert.equal((await response.json()).error,"Expected input proof scheme "+dep.inputProofScheme);
}
const repeated = await attestInput(gateway,{...context,list:toHex(proof)});
assert.equal(repeated.ctDigest,attestation.ctDigest);
assert.equal(repeated.handle,attestation.handle);
const verify = async (user, list) => {
  const r = await fetch(gateway+"/input", {method:"POST", headers:{"content-type":"application/json"},
    body:JSON.stringify({...context,user,list,scheme:dep.inputProofScheme})});
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, "Input verification failed");
  return r.status;
};
const ordinaryFile = file+".ordinary.bin";
if (broadcast && !fs.existsSync(ordinaryFile)) fs.writeFileSync(ordinaryFile, Buffer.from((await encrypt(publicKey, 1n)).slice(2), "hex"), {flag:"wx"});
const ordinary = fs.readFileSync(ordinaryFile);
if (process.env.FHISH_PROOF_CHECKER) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fhish-proof-check-"));
  try {
    const pk=path.join(dir,"public_key.bin"), crs=path.join(dir,"crs.bin");
    fs.writeFileSync(pk,publicKey); fs.writeFileSync(crs,crsBytes);
    const check=(list,metadata)=>execFileSync(process.env.FHISH_PROOF_CHECKER,
      ["check-input-proof","--public-key",pk,"--crs",crs,"--list",list,"--metadata",metadata,"--ty","5"],{stdio:"pipe"});
    check(file+".proven.bin",row.metadata);
    const rejectedFor = reason => error => error.status === 1 && reason.test(String(error.stderr));
    assert.throws(()=>check(file+".proven.bin",inputProofDomain({...context,user:bob,chainId:dep.chainId,executor:dep.executor})),rejectedFor(/invalid compact-PKE proof/));
    assert.throws(()=>check(ordinaryFile,row.metadata),rejectedFor(/invalid proven input/));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

const save = () => {
  if (!broadcast) return;
  fs.writeFileSync(file+".tmp", JSON.stringify(record,null,2)+"\n");
  fs.renameSync(file+".tmp",file);
};
const checks = record.rejections ??= {};
checks.replay ??= {};
checks.ordinary ??= {};
checks.replay.gatewayHttp = await verify(bob, toHex(proof));
checks.ordinary.gatewayHttp = await verify(alice, toHex(ordinary));
checks.ordinary.listHash = keccak256(ordinary);

// Construct the exact content address the legacy input path would have signed.
const wasm = require("node-tfhe");
const packed = wasm.CompactCiphertextList.safe_deserialize(ordinary,1n<<20n);
assert.equal(packed.len(),1);
const expanded = packed.expand().get_uint64(0);
checks.ordinary.ctDigest = sha3hex(Buffer.concat([Buffer.from([5]),expanded.safe_serialize(1n<<20n)]));
expanded.free();packed.free();
const fields = ["bytes32","bytes","bytes"].map(type=>({type}));
const [, signer] = decodeAbiParameters(fields,attestation.proof);
const digest = checks.ordinary.ctDigest;
const handle = await pub.readContract({address:dep.executor,abi:abi("FhishExecutor"),functionName:"inputHandleOf",
  args:[digest,alice,dep.token,5]});
const unsigned = encodeFunctionData({abi:token,functionName:"confidentialTransfer",
  args:[bob,handle,encodeAbiParameters(fields,[digest,signer,"0x"])]});

async function explorer(hash, height) {
  const query = new URLSearchParams({query:"ethereum_tx.ethereumTxHash='"+hash+"'"});
  for (let i=0;i<20;i++) {
    const r = await fetch("https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?"+query);
    const native = r.ok && (await r.json()).tx_responses?.find(t=>Number(t.height)===height);
    if (native) return "https://explore.qore.network/tx/"+native.txhash;
    await new Promise(resolve=>setTimeout(resolve,1500));
  }
  throw Error("Diana has not indexed the native transaction hash");
}

const accepted = await pub.getTransactionReceipt({hash:row.paymentTx});
assert.equal(accepted.status,"success");
assert.equal(Number(accepted.blockNumber),row.block);
const inputEvents = require("viem").parseEventLogs({abi:abi("FhishExecutor"),eventName:"FheOp",logs:accepted.logs});
assert.ok(inputEvents.some(l=>l.address.toLowerCase()===dep.executor && l.args.op===7 && l.args.a===row.inputDigest && l.args.c===row.inputHandle));
row.feeWei=String(accepted.gasUsed*accepted.effectiveGasPrice);
row.explorer = await explorer(row.paymentTx,row.block);
save();
for (const [name, actor, data, error] of [
  ["replay",bob,tx.input,"BadInputHandle()"],
  ["ordinary",alice,unsigned,"BadInputSignature()"],
]) {
  const check = checks[name];
  const call = {from:actor,to:dep.token,data,gas:toHex(350000)};
  const at = check.block ? toHex(check.block - 1) : "latest";
  const rpc = await fetch("https://evm-testnet.qore.host", {method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_call",params:[call,at]})}).then(r=>r.json());
  assert.equal(rpc.error?.data, toFunctionSelector(error), "Expected the input check to revert");
  Object.assign(check,{from:call.from,to:call.to,calldataHash:keccak256(data),error,revertData:rpc.error.data});
  save();
  if (broadcast && (!check.hash || !await pub.request({method:"eth_getTransactionByHash",params:[check.hash]}))) {
    const role=name === "replay" ? "bob" : "alice";
    const signer=clients("diana",accountKeys("diana")[role]);
    assert.equal(signer.account.address.toLowerCase(),actor.toLowerCase());
    const gasPrice=check.gasPriceWei ? BigInt(check.gasPriceWei) : await pub.getGasPrice();
    assert.ok(gasPrice<=150000000000n);
    const nonce=await pub.getTransactionCount({address:call.from,blockTag:"pending"});
    assert.equal(check.nonce ?? nonce,nonce,"An outstanding rejection transaction needs reconciliation");
    const signed=await signer.wallet.signTransaction({to:call.to,data,gas:350000n,gasPrice,type:"legacy",nonce});
    const hash=keccak256(signed);
    assert.equal(check.hash ?? hash,hash);
    Object.assign(check,{hash,nonce,gasPriceWei:String(gasPrice)});
    save();
    assert.equal(await signer.wallet.sendRawTransaction({serializedTransaction:signed}),hash);
  }
  if (check.hash) {
    const receipt = await pub.waitForTransactionReceipt({hash:check.hash,timeout:60000});
    assert.equal(receipt.status,"reverted");
    assert.equal(receipt.logs.length,0);
    const sent = await pub.getTransaction({hash:check.hash});
    assert.equal(sent.from.toLowerCase(),call.from.toLowerCase());
    assert.equal(sent.to.toLowerCase(),dep.token);
    assert.equal(sent.input,data);
    Object.assign(check,{block:Number(receipt.blockNumber),status:receipt.status,
      gasUsed:String(receipt.gasUsed),feeWei:String(receipt.gasUsed*receipt.effectiveGasPrice)});
    check.explorer = await explorer(check.hash,check.block);
    save();
  }
  console.log(name, error, check.explorer ?? "confirmed by eth_call");
}

if (!broadcast) assert.deepEqual(record,original,"Recorded evidence differs from the public verification");
