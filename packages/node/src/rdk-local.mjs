// Replay archived Diana DA bytes through x/rdk on a disposable single-validator node.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { anchorSignBytesForBatch, createRdkClient, createRdkRegistry, createRollupMsg,
  decodeWireBytes, postRollupDataMsg, postedDataHash } from "@qorechain/rdk";
import { toHex, hexToBytes } from "viem";
import { identity, msg, signProofOfPossession } from "../../../deploy/demo/chain.mjs";
import { connectNative } from "../../../cosmos/transport.mjs";
import { rollup, settlementMessage } from "./rdk-batch.mjs";
import { ROOT } from "./lib.mjs";
import { mldsa87 } from "@qorechain/pqc";

const dir = new URL("../../../docs/proof/",import.meta.url);
const payload = fs.readFileSync(new URL("rdk-67-payload.bin",dir));
const wire = JSON.parse(fs.readFileSync(new URL("rdk-67-native-calldata.json",dir)));
const registry = createRdkRegistry();
const decoded = wire.messages.map(m => registry.decode({typeUrl:m.typeUrl,value:hexToBytes(m.protobufHex)}));
const [post,submit] = decoded;
assert.deepEqual(Buffer.from(post.data),payload);
assert.equal(toHex(postedDataHash(payload)),toHex(submit.dataHash));
assert.equal(post.rollupId,submit.rollupId);
const account = identity(toHex(randomBytes(32)),randomBytes(32));
const rest = "http://127.0.0.1:14317", rpc = "http://127.0.0.1:27657", chainId = "qorechain-devnet";
const home = fs.mkdtempSync(path.join(os.tmpdir(),"fhish-rdk-chain-"));
const launcher = process.env.FHISH_LOCALNET_RUNNER ?? path.join(ROOT,"cosmos/scripts/localnet.sh");
const node = spawn(launcher,[home,account.cosmos],{stdio:["ignore","ignore","inherit"]});
const stopped = once(node,"exit");
let exited = false;
stopped.then(() => {exited = true;});
const options = {rpc,rest,chainId,account,simulationGas:1200000,signBytesVersion:"v2"};
let signing;
try {
  let ready = false;
  for (let i=0;i<180 && !exited;i++) {
    const status = await fetch(rpc+"/status",{signal:AbortSignal.timeout(2000)}).then(r=>r.json()).catch(()=>null);
    if (status) {
      assert.equal(status.result.node_info.network,chainId);
      if (Number(status.result.sync_info.latest_block_height)>0 && (await fetch(rest+"/cosmos/auth/v1beta1/accounts/"+account.cosmos).catch(()=>null))?.ok) {ready=true;break;}
    }
    await delay(1000);
  }
  assert.ok(ready,"Local QoreChain did not start with the funded replay identity");
  signing = await connectNative({...options,signMode:"classical"});
  const register = msg.pqc.registerPqcKeyV2({sender:account.cosmos,publicKey:account.pqc.publicKey,algorithmId:1,keyType:"hybrid",
    ecdsaPubkey:hexToBytes(account.publicKey),proofOfPossession:signProofOfPossession({chainId,account:account.cosmos,keypair:account.pqc})});
  const registration = await signing.transact([register]);
  assert.equal(registration.code,0,registration.rawLog);
  signing.close();
  signing = await connectNative({...options,registry});
  const rdk = createRdkClient({endpoints:{rest,rpc}});
  const params = await rdk.params();
  const creation = await signing.transact([createRollupMsg({creator:account.cosmos,rollupId:post.rollupId,profile:rollup.profile,
    vmType:rollup.vmType,stakeAmount:params.minStakeForRollup})]);
  assert.equal(creation.code,0,creation.rawLog);
  const native = await rdk.rest.getRollup(post.rollupId);
  const prepared = {post:postRollupDataMsg({poster:account.cosmos,rollupId:post.rollupId,data:payload}),
    root:toHex(submit.stateRoot),dataHash:toHex(submit.dataHash),txCount:Number(submit.txCount)};
  const batchIndex = submit.batchIndex;
  const anchorSignature = native.layerId ? mldsa87.sign(account.pqc.secretKey,anchorSignBytesForBatch({
    chainId,layerId:native.layerId,batchIndex,stateRoot:prepared.root,txCount:prepared.txCount})) : undefined;
  const receipt = await signing.transact([prepared.post,settlementMessage(prepared,{batchIndex,anchorSignature})]);
  assert.equal(receipt.code,0,receipt.rawLog);
  const batch = await rdk.rest.getBatch(post.rollupId,batchIndex);
  assert.equal(toHex(decodeWireBytes(batch.stateRoot)),prepared.root);
  assert.equal(toHex(decodeWireBytes(batch.dataHash)),prepared.dataHash);
  assert.equal(batch.txCount,prepared.txCount);
  const tx = await fetch(rest+"/cosmos/tx/v1beta1/txs/"+receipt.transactionHash).then(r=>r.json());
  assert.deepEqual(Buffer.from(tx.tx.body.messages[0].data,"base64"),payload);
  console.log(JSON.stringify({chainId,rollupId:post.rollupId,poster:account.cosmos,registration:registration.transactionHash,
    creation:creation.transactionHash,postAndSubmit:receipt.transactionHash,height:receipt.height,code:receipt.code,
    layerId:native.layerId,anchorSignatureBytes:anchorSignature?.length ?? 0,payloadBytes:payload.length,dataHash:prepared.dataHash,stateRoot:prepared.root,txCount:batch.txCount},null,2));
} finally {
  signing?.close();
  if (!exited) {node.kill("SIGTERM");await stopped;}
  fs.rmSync(home,{recursive:true,force:true});
}
