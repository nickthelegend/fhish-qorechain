import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createRdkRegistry, postedDataHash } from "@qorechain/rdk";
import { toHex } from "viem";
import { prepareBatch, settlementMessage } from "../src/rdk-batch.mjs";

test("Diana batch 67 reproduces the signed EVM root and both native RDK messages", () => {
  const { evm, native } = JSON.parse(
    readFileSync(new URL("../../../docs/proof/rdk-diana.json", import.meta.url)),
  );
  const prepared = prepareBatch(
    { chainId: 9800, settlement: evm.settlement, coprocessorAccount: evm.sender },
    evm.batchId,
    evm.fromSeq,
    evm.results,
    evm.digests,
  );
  assert.equal(prepared.root, evm.root);
  assert.equal(prepared.dataHash, native.dataHash);
  const registry = createRdkRegistry();
  const dir = new URL("../../../docs/proof/",import.meta.url);
  assert.deepEqual(Buffer.from(prepared.post.value.data),readFileSync(new URL("rdk-67-payload.bin",dir)));
  const archive = JSON.parse(readFileSync(new URL("rdk-67-native-calldata.json",dir)));
  assert.equal(archive.messages[0].protobufHex,toHex(registry.encode(prepared.post)));
  const receipt = JSON.parse(readFileSync(new URL("rdk-67-local-replay.json",dir)));
  assert.equal(receipt.chainId,"qorechain-devnet");
  assert.equal(receipt.code,0);
  assert.equal(receipt.dataHash,prepared.dataHash);
  assert.equal(receipt.stateRoot,prepared.root);
  const wire = registry.encodeAsAny(prepared.post);
  assert.equal(toHex(postedDataHash(wire.value)), native.postMessageSha256);
  const post = registry.decode(wire);
  assert.equal(post.poster, native.poster);
  assert.equal(post.data.length, native.payloadBytes);
  const submit = registry.decode(registry.encodeAsAny(settlementMessage(prepared, { batchIndex: 0n })));
  assert.equal(submit.rollupId, post.rollupId);
  assert.equal(submit.sequencer, post.poster);
  assert.equal(toHex(submit.stateRoot), evm.root);
  assert.equal(toHex(submit.dataHash), toHex(postedDataHash(post.data)));
  assert.equal(submit.txCount, BigInt(evm.results.length));
});
