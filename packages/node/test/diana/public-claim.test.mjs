// Read-only regression using the real native order whose Ethereum receipt has no logs.
import assert from "node:assert/strict";
import test from "node:test";
import { zeroHash } from "viem";
import { abi, chainIndex, clients, loadDeployment } from "../../src/lib.mjs";
import { publicClaim } from "../../src/public-claim.mjs";

test("Diana request 32 has an authorized handle and a final inclusion proof without an executor event", async () => {
  const { pub } = clients("diana");
  const dep = loadDeployment("diana");
  const index = await chainIndex(pub, dep);
  const snapshot = { blockNumber: BigInt(index.head) };
  const [handle, requester, , created] = await pub.readContract({
    address: dep.oracle, abi: abi("FhishDecryptionOracle"), functionName: "requests", args: [32n], ...snapshot,
  });
  assert.equal(created, 11142836n);
  assert(!index.ops.some(op => op.result === handle));
  const ex = { address: dep.executor, abi: abi("FhishExecutor"), ...snapshot };
  assert(await pub.readContract({ ...ex, functionName: "publicDecryptable", args: [handle] }));
  assert(await pub.readContract({ ...ex, functionName: "isAllowed", args: [handle, requester] }));
  const claim = await publicClaim(pub, dep, index, handle);
  assert.equal(claim.batch.id, 173);
  assert.equal(claim.batch.leaves.find(l => l.result === handle).seq, 1806);
  assert.equal(await publicClaim(pub, dep, index, zeroHash), null);
});
