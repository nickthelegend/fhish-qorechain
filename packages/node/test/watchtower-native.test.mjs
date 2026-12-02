import assert from "node:assert/strict";
import test from "node:test";
import {chainIndex, clients, loadDeployment} from "../src/lib.mjs";
import {reconstructOrderTransitions, watchtowerOperations} from "../src/watchtower.mjs";
import {recordCalldata, replayReport} from "../../../deploy/vps/replay-epochs.mjs";

const dep = loadDeployment("diana");
const tx = "CCFA6F81309140A5645312A31095D9ACAFD2E3154333C6A4AE16857D40404DC2";
const posting = "0x895bfefe6b86bcdb14ae73ca05606358d7097c671e3d9660f029cb4113726500";
const block = 11142836;
// First two transitions of the native execution. The add consumes the recovered constant.
const order = {
  block, tx, price:16n, before:1791,
  handles:["0x8cd5a0da5f9590fd04d940d884c8fc36aace9ab2b2aad820945f20d880a10501"],
  accumulators:[
    "0xbe3b734a246b81f46564a17b4d748e6e5a50ed45af61388bf6985ee3fef61bd3",
    "0x5c5a9c0c190fff4f4e3fcb24f1009ae2ca18cd17a6c3c1c2020327d68dad4c5e",
    "0x4551ba1f526e524b2103d2bd2e12dbbde52c07428f97d73185c0f8c8be61aa1a",
  ],
};

test("calldata, prior state and every accumulator link constrain native operations", () => {
  const [constant, add] = reconstructOrderTransitions(dep, order, new Map());
  assert.equal(constant.result, "0x0b90b270276edff67dc3527095e05240b89e858ddec6c3a20cb88a73ac570501");
  assert.equal(add.result, "0x774cb6afc12a4dc67dc239fdba05b8d44663f8dfb06735604b529148f5280501");
  assert.equal(add.a, order.handles[0]);
  assert.equal(add.b, constant.result);
  assert.throws(() => reconstructOrderTransitions(dep, {...order, price:17n}, new Map()), /transition 1792/);
  assert.throws(() => reconstructOrderTransitions(dep, {...order, handles:[]}, new Map()), /transition 1793/);
  assert.throws(() => reconstructOrderTransitions(dep, {...order, accumulators:order.accumulators.toReversed()}, new Map()), /transition 1792/);
  const indexed = new Map([[constant.seq, constant]]);
  assert.deepEqual(reconstructOrderTransitions(dep, order, indexed), [add]);
  indexed.set(constant.seq, {...constant, result:add.result});
  assert.throws(() => reconstructOrderTransitions(dep, order, indexed), /Indexed executor transition differs/);
});

test("calldata provenance cannot turn a replay difference into a match", () => {
  const [constant, add] = reconstructOrderTransitions(dep, order, new Map());
  const row = {tx:posting, matched:1, differences:[{seq:add.seq}], unavailable:[]};
  for (const op of [constant, add]) recordCalldata(row, op);
  const batch = {id:173, tx:posting, leaves:[constant, add], final:true};
  const report = replayReport({}, [batch], new Map(), {173:row});
  for (const totals of [report, report.epochs[1]]) {
    assert.equal(totals.reconstructedFromCalldata, 2);
    assert.equal(totals.matched, 1);
    assert.equal(totals.differences, 1);
    assert.equal(totals.finalizedDifferences, 1);
  }
  assert.equal(report.epochs[0].reconstructedFromCalldata, 0);
  assert.deepEqual(row.calldataOperations, [1792,1793].map(seq => ({seq,block,tx})));
});

test("Diana batch 173 resolves to a logless native call, including its final producedBy check",
  {skip:process.env.FHISH_LIVE !== "1"}, async () => {
    const {pub} = clients("diana");
    const index = await chainIndex(pub, dep);
    const batch = index.batches[173];
    assert.equal(batch.tx, posting);
    const missing = batch.leaves.filter(l => !index.ops.some(op => op.seq === l.seq));
    assert.deepEqual(missing.map(l => l.seq), Array.from({length:15}, (_, i) => 1792+i));
    const {ops, errors} = await watchtowerOperations(pub, dep, index, [batch]);
    assert.deepEqual([...errors], []);
    for (const leaf of missing) {
      const op = ops.get(leaf.seq);
      assert.equal(op.result, leaf.result);
      assert.equal(op.nativeTx, tx);
      assert.equal(op.block, block);
    }
    // A faulty RPC response at the final link must leave the entire range unavailable.
    const last = missing.at(-1);
    const inconsistent = {readContract: req =>
      req.functionName === "producedBy" && req.args[0] === last.result ? 0n : pub.readContract(req)};
    const rejected = await watchtowerOperations(inconsistent, dep, index, [batch]);
    for (const {seq} of missing) {
      assert.equal(rejected.ops.has(seq), false);
      assert.match(rejected.errors.get(seq), /producedBy differs at sequence 1806/);
    }
  });
