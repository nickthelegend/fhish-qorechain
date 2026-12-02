// A native Cosmos dispatch can create an oracle request and an executor handle
// without Ethereum logs. The committee still needs an independently finalized claim.
import { abi, claimFor, leaf, merkleProof } from "./lib.mjs";

export async function publicClaim(pub, dep, index, handle) {
  const indexed = claimFor(index, handle);
  if (indexed) return indexed;
  const blockNumber = BigInt(index.head);
  const seq = await pub.readContract({
    address: dep.executor, abi: abi("FhishExecutor"), functionName: "producedBy", args: [handle], blockNumber,
  });
  if (!seq) return null;
  for (const batch of index.batches.toReversed()) {
    if (!batch.final || seq < BigInt(batch.fromSeq) || seq > BigInt(batch.toSeq)) continue;
    const offset = Number(seq) - batch.fromSeq;
    const entry = batch.leaves[offset];
    if (entry?.result !== handle || entry.seq !== Number(seq)) continue;
    const proof = merkleProof(batch.leaves.map(l => leaf(l.seq, l.result, l.digest)), offset);
    const valid = await pub.readContract({
      address: dep.settlement, abi: abi("FhishSettlement"), functionName: "verifyResult",
      args: [BigInt(batch.id), seq, handle, entry.digest, proof], blockNumber,
    });
    if (valid) return { batch, digest: entry.digest, proof };
  }
  return null;
}
