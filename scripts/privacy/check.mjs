// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { isRedacted } from "./publication.mjs";
import { OPS } from "../../packages/node/src/shared.mjs";
import { markers, read, ROOT } from "./common.mjs";
import { patterns, scanner, scenarioValues } from "./scan.mjs";

for (const [name, number] of Object.entries(markers)) {
  for (const { encoding, needle } of patterns(name, number)) {
    const s = scanner();
    s.scan("control", "probe", Buffer.concat([Buffer.from([0x71]), needle, Buffer.from([0x72])]));
    assert.ok(s.result().hits.some((h) => h.encoding === encoding && h.marker === name));
  }
}
for (const [name, value] of Object.entries(markers)) {
  const s = scanner();
  const mixed = value.toString(16).replace(
    /[a-f]/g,
    (letter, offset) => offset % 2 ? letter : letter.toUpperCase(),
  );
  for (const sample of [mixed, `{"amount":${value}}`, JSON.stringify({ amount: String(value) })]) {
    s.scan("text", "positive", sample);
  }
  assert.equal(s.result().surfaces.text.matchingRecords, 3);
  assert.ok(s.result().hits.every((row) => row.marker === name));
}
const negative = scanner();
negative.scan("control", "negative", Buffer.from("no audit markers in this negative control"));
assert.deepEqual(negative.result().hits, []);
if (process.argv.includes("--controls")) process.exit(0);
const proofDir = path.join(ROOT, "docs/proof");
const corpus = fs.readdirSync(proofDir).filter(f => /\.(json|md)$/i.test(f));
for (const file of corpus) {
  const data = fs.readFileSync(path.join(proofDir, file), "utf8").toLowerCase();
  for (const [name, value] of Object.entries(markers)) {
    const packed = value.toString(16).padStart(16, "0");
    const encodings = [String(value), packed, Buffer.from(packed, "hex").reverse().toString("hex")];
    assert.ok(encodings.every(s => !data.includes(s)), `Published ${name} marker in ${file}`);
  }
}
console.log(`Scanned ${corpus.length} published files for all ${Object.keys(markers).length} distinctive markers.`);
const networks = process.argv.slice(2);
for (const network of networks.length ? networks : ["devchain", "diana"]) {
  assert.ok(["devchain", "diana"].includes(network));
  const r = read(path.join(ROOT, "docs/proof/privacy-audit-" + network + ".json"));
  assert.equal(r.result, "FAIL");
  assert.deepEqual(Object.keys(r.testVectors.distinctiveUint64), Object.keys(markers));
  assert.ok(Object.values(r.testVectors.distinctiveUint64).every(isRedacted));
  assert.equal(r.testVectors.otherKnownIntegers.length, scenarioValues.length);
  assert.ok(r.testVectors.otherKnownIntegers.every(isRedacted));
  assert.ok(Object.values(r.chain.storage.contracts).some((c) => c.fields.includes("FHE.CONFIG_SLOT")));
  assert.equal(r.custody.machineSeparation, "FAIL");
  assert.equal(r.custody.clientKeyFile, false);
  assert.ok(r.chain.transactions > 0 && r.chain.receipts === r.chain.transactions);
  assert.ok(r.chain.ciphertext.operationCount > 0);
  assert.deepEqual(Object.keys(r.chain.operations).sort(), [...OPS].sort());
  assert.equal(r.chain.ciphertext.typedDigestMatches, r.chain.ciphertext.operationCount);
  assert.equal(r.chain.ciphertext.tfheDeserialized, r.chain.ciphertext.distinctBlobs);
  assert.deepEqual(r.chain.issues, []);
  assert.ok(r.chain.storage.words > 0 && Object.keys(r.chain.storage.contracts).length >= 20);
  for (const v of Object.values(r.chain.pqc)) {
    assert.ok(v.accepted > 0);
    assert.equal(v.accepted, v.tamperedRejected);
    assert.equal(v.unexpected, 0);
  }
  assert.ok(r.chain.privateRequests > r.chain.confirmedDeliveries);
  assert.equal(r.encryption.compactDistinct, 200);
  assert.equal(r.encryption.compactBytes.length, 1);
  assert.deepEqual(r.scan.hits, []);
  if (network === "diana") {
    assert.ok(Object.keys(r.fresh.methods).length >= 13);
    assert.ok(r.fresh.sealedRead.wrongRecipientRefused && r.fresh.sealedRead.unauthorizedRequestRefused);
    assert.ok(r.clientPlaintextFiles.length > 0);
    assert.ok([...r.clientPlaintextFiles, ...r.publishedTestOpenings].every(row => isRedacted(row.knownValue)));
    assert.equal(r.archiveReplay.transactions, r.archiveReplay.matching);
    assert.ok(r.archiveReplay.callsAfterIndexZero > 0);
    assert.deepEqual(r.archiveReplay.mismatches, []);
    assert.equal(r.activeCommittee.hybridEnvelopes, 3);
    assert.equal(r.activeCommittee.minedConfirmationBitmap, "0");
    assert.ok(r.activeCommittee.recipientMatchesKnownValue);
    assert.ok(r.minedSelfTransfer.finalResults.length > 0 && r.minedSelfTransfer.block > r.chain.to);
    assert.equal(r.minedSelfTransfer.attestation.changedMessageRejected, true);
    assert.ok(
      r.minedSelfTransfer.batchSignatures.length > 0 &&
        r.minedSelfTransfer.batchSignatures.every((row) => row.accepted && row.changedMessageRejected),
    );
    assert.deepEqual(r.minedSelfTransfer.scan.hits, []);
    assert.equal(r.minedSelfTransfer.authorizedOpening.observed.recipientMatchesKnownValue, true);
    assert.equal(r.minedSelfTransfer.authorizedOpening.outputHandle, r.minedSelfTransfer.outputHandle);

    assert.ok(r.docker.status === "BLOCKED" || (r.docker.addDigest && r.docker.directDecryptionRefusal));
  } else {
    assert.ok(r.sealedRead.wrongRecipientRefused);
    assert.ok(r.httpAndLogs.coprocessor.inputSchemas["app,list,ty,user;type=5"] > 0);
    assert.ok(r.httpAndLogs.coprocessor.inputSchemas["app,list,ty,user;type=0"] > 0);
    assert.ok(r.sealedRead.single.every((x) => !x.zeroFilledMissingMatched));
    assert.ok(r.bridgeSource.transactions && !r.bridgeSource.error);
    for (const capture of Object.values(r.httpAndLogs)) {
      assert.ok(capture.surfaces["HTTP request"].bytes > 0);
      assert.ok(capture.surfaces["service stdio"].records > 0);
      assert.deepEqual(capture.hits, []);
    }
  }
}
console.log("Scanner controls and selected evidence verified.");
