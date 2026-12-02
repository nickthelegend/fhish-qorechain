// The workstation checkpoint migrated after batch 48. Settlement V1 has no evaluator field.
export const workstation = {
  id: "workstation", fromBatch: 0, throughBatch: 48, platform: "darwin-arm64",
  engineSource: "87193a1038ad2c2ebe4daeda91e27b9b196d2e50",
  producerEngineSha256: null, // No executable hash was logged at posting time.
  replayEngineSha256: "8623e0d05fbcc4561a47e888e660f71cacaa5852d86a6b2c9db51954de7a116c",
  replayRayonThreads: 2,
  replayMethod: "Archived replay on Apple M4 from the posting source revision",
};
const linuxHash = "a44661cd2a0ff101b7a46c36e0f04a030ed698c8ae800a84fb9abc3114786abb";
export const linux = {
  id: "vps", fromBatch: 49, throughBatch: null, platform: "linux-x64",
  engineSource: "b80a968ac233f4420cef0bd9b7eb4b05511bf678",
  producerEngineSha256: linuxHash, replayEngineSha256: linuxHash,
  replayRayonThreads: 1,
  replayMethod: "Hosted Linux evaluator",
};
export const digestFormat = "SHA3-256(type byte || tfhe-rs 1.8.2 safe serialization)";

export function recordCalldata(row, op) {
  if (op.nativeTx) (row.calldataOperations ??= []).push({seq:op.seq, block:op.block, tx:op.nativeTx});
}

// Compare actual outputs in posting order. An incompatible or absent transcript leaves the
// whole batch unverified, even if a different evaluator happens to match some of its bytes.
export function workstationRow(batch, archived, ops) {
  const row = {tx:batch.tx,matched:0,differences:[],unavailable:[]};
  const valid = archived?.id === batch.id && archived.tx === batch.tx && archived.root === batch.root &&
    archived.fromSeq === batch.fromSeq && archived.recomputed?.length === batch.leaves.length;
  for (const [i,leaf] of batch.leaves.entries()) {
    const op = ops.get(leaf.seq);
    const recomputed = valid && archived.recomputed[i];
    if (op?.result === leaf.result) recordCalldata(row,op);
    if (op?.result !== leaf.result || !/^0x[0-9a-f]{64}$/.test(recomputed)) {
      row.unavailable.push({seq:leaf.seq,error:"Missing matching workstation transcript or executor operation"});
    } else if (recomputed === leaf.digest) {
      row.matched++;
    } else {
      row.differences.push({seq:leaf.seq,op:op.op,posted:leaf.digest,recomputed});
    }
  }
  return row;
}

function counts() {
  return {batches:0,leaves:0,replayed:0,matched:0,differences:0,finalizedDifferences:0,unavailable:0,pendingLeaves:0,reconstructedFromCalldata:0};
}
function include(totals, batch, row) {
  totals.batches++;
  totals.leaves += batch.leaves.length;
  if (!row) {
    totals.pendingLeaves += batch.leaves.length;
    return;
  }
  if (!row.unavailable.length) totals.replayed++;
  totals.matched += row.matched;
  totals.differences += row.differences.length;
  if (batch.final) totals.finalizedDifferences += row.differences.length;
  totals.unavailable += row.unavailable.length;
  totals.reconstructedFromCalldata += row.calldataOperations?.length ?? 0;
}

export function replayReport(status, batches, workstationRows, linuxRows) {
  const epochs = [workstation,linux].map(epoch => ({...epoch,...counts()}));
  const crossBuildComparison = {epoch:workstation.id,replayEngineSha256:linuxHash,
    description:"Linux replay of workstation postings. These diagnostic counts are published separately from the epoch totals.",
    ...counts()};
  const total = counts();
  const history = batches.map(batch => {
    const early = batch.id <= workstation.throughBatch;
    const epoch = epochs[early ? 0 : 1];
    const hosted = linuxRows[batch.id]?.tx === batch.tx ? linuxRows[batch.id] : null;
    const replay = early ? workstationRows.get(batch.id) : hosted;
    include(epoch,batch,replay);
    include(total,batch,replay);
    if (early) include(crossBuildComparison,batch,hosted);
    return {id:batch.id,epoch:epoch.id,storedStatus:batch.status,chainStatus:batch.final ? "Finalized" : batch.status,
      final:batch.final,finalAt:batch.finalAt,leaves:batch.leaves.length,replay,
      ...(early && {crossBuildComparison:hosted})};
  });
  return {...status,digestFormat,comparisonBasis:"Posted digest versus replay with the posting epoch's evaluator",
    ...total,epochs,crossBuildComparison,history};
}
