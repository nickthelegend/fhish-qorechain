// Reconstruct the proposed native messages from the mined Diana posting calldata.
import assert from "node:assert/strict";
import fs from "node:fs";
import { mldsa87 } from "@qorechain/pqc";
import { anchorSignBytesForBatch, createRdkRegistry } from "@qorechain/rdk";
import { decodeFunctionData, hexToBytes, toHex, keccak256 } from "viem";
import { abi, clients, loadDeployment, mldsaKeys, readSecret } from "./lib.mjs";
import { prepareBatch, settlementMessage } from "./rdk-batch.mjs";

const dir = new URL("../../../docs/proof/",import.meta.url);
const {evm,native} = JSON.parse(fs.readFileSync(new URL("rdk-diana.json",dir)));
const {pub} = clients("diana");
assert.equal(await pub.getChainId(),9800);
const tx = await pub.getTransaction({hash:evm.tx});
assert.equal(tx.to.toLowerCase(),evm.settlement);
assert.equal(tx.from.toLowerCase(),evm.sender);
const decoded = decodeFunctionData({abi:abi("FhishSettlement"),data:tx.input});
assert.equal(decoded.functionName,"postBatch");
const [last,results,digests] = decoded.args;
assert.equal(String(last),evm.toSeq);
assert.deepEqual(results,evm.results);
assert.deepEqual(digests,evm.digests);
const prepared = prepareBatch({chainId:9800,settlement:evm.settlement,coprocessorAccount:evm.sender},
  evm.batchId,evm.fromSeq,results,digests);
assert.equal(prepared.root,evm.root);
assert.equal(prepared.dataHash,native.dataHash);
assert.equal(prepared.post.value.data.length,native.payloadBytes);
const registry = createRdkRegistry();
const layerId = native.rollupId;
const signBytes = anchorSignBytesForBatch({chainId:"qorechain-diana",layerId,batchIndex:0n,stateRoot:prepared.root,txCount:prepared.txCount});
const filename = new URL("rdk-67-native-calldata.json",dir);
const saved = fs.existsSync(filename) && JSON.parse(fs.readFileSync(filename));
let anchorSignature;
if (saved?.layerId === layerId) {
  const {typeUrl,protobufHex} = saved.messages[1];
  anchorSignature = registry.decode({typeUrl,value:hexToBytes(protobufHex)}).anchorSignature;
} else {
  assert.ok(process.argv.includes("--prepare-anchor"),"Initial export requires --prepare-anchor on the signing workstation");
  const keys = mldsaKeys(readSecret(".data/diana/keys/coprocessor.mldsa.seed"));
  anchorSignature = mldsa87.sign(keys.secretKey,signBytes);
}
const pk = hexToBytes(decoded.args[3]);
assert.equal(keccak256(pk),loadDeployment("diana").coprocessorKeyHash);
assert.ok(mldsa87.verify(pk,signBytes,anchorSignature),"Invalid Diana anchor signature");
const messages = [prepared.post,settlementMessage(prepared,{batchIndex:0n,anchorSignature})];
const description = {sourceTx:tx.hash,sourceCalldataKeccak256:keccak256(tx.input),payloadSha256:prepared.dataHash,
  nativeIndex:0, chainId:"qorechain-diana", layerId, anchorSignBytes:toHex(signBytes), messages:messages.map(msg => ({typeUrl:msg.typeUrl,protobufHex:toHex(registry.encode(msg))}))};
fs.writeFileSync(new URL("rdk-67-payload.bin",dir),prepared.post.value.data);
fs.writeFileSync(new URL("rdk-67-evm-calldata.hex",dir),tx.input+"\n");
fs.writeFileSync(new URL("rdk-67-native-calldata.json",dir),JSON.stringify(description,null,2)+"\n");
