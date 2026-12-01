// Check the reporting regression against the actual, immutable Diana postings.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {chainIndex, clients, loadDeployment} from "../../packages/node/src/lib.mjs";
import {replayReport, workstationRow} from "./replay-epochs.mjs";

const proof = name => JSON.parse(fs.readFileSync(new URL("../../docs/proof/"+name,import.meta.url)));
test("the Diana epoch report preserves the drill, cross-build comparisons and missing evidence",
  {skip:process.env.FHISH_LIVE !== "1"}, async () => {
    const before = proof("watchtower-linux-before-diana.json");
    const archive = proof("watchtower-workstation-diana.json");
    const index = await chainIndex(clients("diana").pub,loadDeployment("diana"));
    const batches = index.batches.slice(0,before.observedBatches);
    const ops = new Map(index.ops.map(op => [op.seq,op]));
    const linux = Object.fromEntries(before.history.map(b => [b.id,b.replay]));
    const mac = new Map(archive.rows.map(a => [a.id,workstationRow(batches[a.id],a,ops)]));
    const report = replayReport({},batches,mac,linux);
    assert.deepEqual([report.replayed,report.matched,report.differences,report.finalizedDifferences,report.unavailable],
      [89,1105,1,0,0]);
    assert.deepEqual(report.epochs.map(e => [e.batches,e.matched,e.differences]),[[49,741,1],[40,364,0]]);
    assert.equal(report.crossBuildComparison.differences,before.differences);
    const disputed = report.history[6];
    assert.equal(disputed.chainStatus,"Invalid");
    assert.equal(disputed.replay.differences[0].seq,103);
    assert.equal(disputed.replay.differences[0].recomputed,proof("diana-e2e.json").dispute.correctDigest);
    assert.equal(report.history[9].chainStatus,"Finalized");
    assert.equal(report.history[9].storedStatus,"Pending");

    // Batch 9 replaces batch 6's sequence range. Its transcript must never verify batch 6.
    mac.set(6,workstationRow(batches[6],archive.rows[9],ops));
    const missing = replayReport({},batches,mac,linux);
    assert.equal(missing.unavailable,2);
    assert.equal(missing.replayed,88);
    assert.equal(missing.history[6].replay.matched,0);
    assert.deepEqual(missing.history[6].crossBuildComparison,linux[6]);
  });
