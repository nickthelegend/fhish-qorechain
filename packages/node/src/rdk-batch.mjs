// A native RDK post contains only public Fhish handles, ciphertext digests and their EVM domain.
import {
  createRdkClient,
  hexToBech32,
  postedDataHash,
  postRollupDataMsg,
  presets,
  submitBatchMsg,
} from "@qorechain/rdk";
import { encodeAbiParameters, hexToBytes, stringToHex, toHex } from "viem";
import { leaf, merkleRoot } from "./shared.mjs";

export const rollup = presets.enterprise({ rollupId: "fhish-diana" }).build();
const schema = [
  "bytes16",
  "uint256",
  "address",
  "uint256",
  "uint64",
  "uint64",
  "bytes32",
  "bytes32[]",
  "bytes32[]",
].map((type) => ({ type }));

export async function dianaBatchCapacity() {
  const { maxPostedDataBytes } = await createRdkClient({ network: "testnet" }).params();
  // ABI head, two array length words, then one handle and one digest per operation.
  const count = Math.floor((maxPostedDataBytes - 32 * (schema.length + 2)) / 64);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Invalid native DA post size limit");
  return count;
}

export function prepareBatch(dep, id, first, results, digests) {
  if (!results.length || results.length !== digests.length) throw new Error("Invalid Fhish batch leaves");
  const last = BigInt(first) + BigInt(results.length - 1);
  const leaves = results.map((result, i) => leaf(BigInt(first) + BigInt(i), result, digests[i]));
  const root = merkleRoot(leaves);
  const payload = hexToBytes(
    encodeAbiParameters(schema, [
      stringToHex("FHISH_RDK_DA_V1", { size: 16 }),
      BigInt(dep.chainId),
      dep.settlement,
      BigInt(id),
      BigInt(first),
      last,
      root,
      results,
      digests,
    ]),
  );
  const poster = hexToBech32(dep.coprocessorAccount);
  const post = postRollupDataMsg({ poster, rollupId: rollup.rollupId, data: payload });
  return { root, post, dataHash: toHex(postedDataHash(post.value.data)), txCount: results.length };
}

export function settlementMessage(prepared, { batchIndex, prevStateRoot, anchorSignature }) {
  return submitBatchMsg({
    sequencer: prepared.post.value.poster,
    rollupId: rollup.rollupId,
    stateRoot: prepared.root,
    txCount: prepared.txCount,
    dataHash: prepared.dataHash,
    batchIndex,
    prevStateRoot,
    anchorSignature,
  });
}
