// MIT · Copyright (c) 2026 Nivesh Gajengi
// Attach the independently observed active committee and the newly mined payment to the archive report.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { abi, clients } from "../../packages/node/src/lib.mjs";
import { events } from "../../packages/node/src/usecases/index.mjs";
import { flip, read, ROOT, viem } from "./common.mjs";
const [kmsFile, paymentFile, outputFile] = process.argv.slice(2);
const verifyOnly = kmsFile === "--verify";
assert.ok(
  verifyOnly || kmsFile && paymentFile && outputFile,
  "Use --verify or pass the committee, payment and output evidence files",
);
const reportFile = path.join(ROOT, "docs/proof/privacy-audit-diana.json");
const r = read(reportFile),
  kms = verifyOnly ? r.activeCommittee : read(kmsFile),
  p = verifyOnly ? r.minedSelfTransfer : read(paymentFile);
const dep = read(path.join(ROOT, verifyOnly ? "deployments/diana-original.json" : "deployments/diana.json"));
const { pub } = clients("diana");
assert.equal(await pub.getChainId(), dep.chainId);
assert.equal(kms.executor, r.executor);
assert.equal(p.executor, r.executor);
assert.equal(p.app, dep.token);
const readAt = (address, name, functionName, args, blockNumber) =>
  pub.readContract({ address, abi: abi(name), functionName, args, blockNumber: BigInt(blockNumber) });
const rc = await pub.getTransactionReceipt({ hash: kms.requestTx });
const request = events(rc, "FhishDecryptionOracle", dep.oracle, "UserDecryptionRequested").find((e) =>
  String(e.id) === kms.request
);
assert.equal(request.user.toLowerCase(), dep.roles.bob.toLowerCase());
assert.equal(kms.verifiedNodes.length, kms.hybridEnvelopes);
assert.equal(
  await readAt(dep.oracle, "FhishDecryptionOracle", "deliverySigners", [request.id], kms.block),
  BigInt(kms.minedConfirmationBitmap),
);
kms.blockHash = (await pub.getBlock({ blockNumber: BigInt(kms.block) })).hash;
const rec = await pub.getTransactionReceipt({ hash: p.tx });
assert.equal(rec.status, "success");
assert.equal(Number(rec.blockNumber), p.block);
const movement = events(rec, "ConfidentialQOR", dep.token, "ConfidentialTransfer")[0];
assert.equal(movement.toBalance, p.outputHandle);
assert.equal(movement.from, movement.to);
assert.equal(movement.from, p.actor);
assert.equal(
  await pub.getStorageAt({ address: dep.token, slot: p.balanceSlot, blockNumber: rec.blockNumber }),
  p.outputHandle,
);
const ops = events(rec, "FhishExecutor", dep.executor, "FheOp");
assert.equal(p.finalResults.length, ops.length);
for (const [i, row] of p.finalResults.entries()) {
  assert.equal(ops[i].result, row.handle);
  assert.equal(String(ops[i].seq), row.seq);
  assert.ok(
    await readAt(dep.settlement, "FhishSettlement", "verifyResult", [
      BigInt(row.batch),
      BigInt(row.seq),
      row.handle,
      row.digest,
      row.proof,
    ], p.finalBlock),
  );
}
const pqc = viem.parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]);
async function signature(tx, pk, sig, digest) {
  assert.equal(viem.keccak256(pk), dep.coprocessorKeyHash);
  assert.equal((pk.length - 2) / 2, 2592);
  assert.equal((sig.length - 2) / 2, 4627);
  const verify = (d) =>
    pub.readContract({
      address: "0x0000000000000000000000000000000000000a01",
      abi: pqc,
      functionName: "pqcVerify",
      args: [pk, sig, d],
      blockNumber: BigInt(p.finalBlock),
    });
  assert.equal(await verify(digest), true);
  assert.equal(await verify(flip(digest)), false);
  return { tx, digest, signer: dep.coprocessorKeyHash, accepted: true, changedMessageRejected: true };
}
const tx = await pub.getTransaction({ hash: p.tx });
const decoded = viem.decodeFunctionData({ abi: abi("ConfidentialQOR"), data: tx.input });
assert.equal(decoded.functionName, "confidentialTransfer");
assert.equal(decoded.args[1], p.externalHandle);
const [input, pk, sig] = viem.decodeAbiParameters(
  viem.parseAbiParameters("bytes32,bytes,bytes"),
  decoded.args[2],
);
assert.equal(input, p.inputDigest);
const att = await readAt(dep.executor, "FhishExecutor", "inputAttestationDigest", [
  p.externalHandle,
  input,
  p.actor,
  dep.token,
], p.block);
p.attestation = await signature(p.tx, pk, sig, att);
p.batchSignatures = [];
for (const hash of p.batchTransactions) {
  const posted = await pub.getTransactionReceipt({ hash });
  assert.equal(posted.status, "success");
  const e = events(posted, "FhishSettlement", dep.settlement, "BatchPosted")[0];
  const t = await pub.getTransaction({ hash });
  const { args } = viem.decodeFunctionData({ abi: abi("FhishSettlement"), data: t.input });
  const d = await readAt(dep.settlement, "FhishSettlement", "batchDigest", [
    e.batchId,
    e.fromSeq,
    e.toSeq,
    e.opsAcc,
    e.resultsRoot,
  ], p.finalBlock);
  p.batchSignatures.push(await signature(hash, args[3], args[4], d));
}
assert.ok(p.batchSignatures.length);
p.blockHash = rec.blockHash;
p.finalBlockHash = (await pub.getBlock({ blockNumber: BigInt(p.finalBlock) })).hash;
for (const scan of [p.inputScan, p.scan, kms.scan]) assert.deepEqual(scan.hits, []);
const output = verifyOnly ? p.authorizedOpening : read(outputFile);
assert.equal(output.payment, p.tx);
assert.equal(output.outputHandle, p.outputHandle);
assert.equal(
  output.observed.ciphertextDigest,
  p.finalResults.find((row) => row.handle === p.outputHandle).digest,
);
const oldBalance = await readAt(dep.token, "ConfidentialQOR", "balanceOf", [p.actor], p.block - 1);
assert.equal(oldBalance, output.previousHandle);
for (const [hash, handle] of [[output.previousRequest, oldBalance], [output.requestTx, p.outputHandle]]) {
  const receipt = await pub.getTransactionReceipt({ hash });
  const req = events(receipt, "FhishDecryptionOracle", dep.oracle, "UserDecryptionRequested").find((x) =>
    x.handle === handle && x.user === p.actor
  );
  assert.ok(req);
  if (hash === output.requestTx) {
    assert.equal(receipt.blockHash, output.requestBlockHash);
    assert.equal(String(req.id), output.observed.request);
    assert.equal(
      String(
        await readAt(dep.oracle, "FhishDecryptionOracle", "deliverySigners", [req.id], output.observed.block),
      ),
      output.observed.minedConfirmationBitmap,
    );
  }
}
assert.ok(output.unauthorizedCallerRefused && output.observed.recipientMatchesKnownValue);
assert.ok(new Set(output.observed.verifiedNodes).size >= 2);
assert.deepEqual(output.observed.scan.hits, []);
assert.deepEqual(output.scan.hits, []);
p.authorizedOpening = output;
if (verifyOnly) {
  console.log("Verified recorded live committee and payment anchors against Diana");
} else {
  r.activeCommittee = kms;
  r.minedSelfTransfer = p;
  r.activeEvidenceVerifiedAt = new Date().toISOString();
  fs.writeFileSync(reportFile + ".tmp", JSON.stringify(r, null, 2) + "\n");
  fs.renameSync(reportFile + ".tmp", reportFile);
  console.log("Verified and attached live committee, self-transfer and settlement");
}
