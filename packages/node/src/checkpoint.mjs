// An operator may stage one recovered block beside state.json. Its operation bodies
// must reproduce the executor accumulator and its ciphertexts must re-evaluate.
import assert from "node:assert/strict";
import fs from "node:fs";
import { encodeAbiParameters, keccak256, parseAbiParameters } from "viem";
import { OPS, engineRequestFor, hx, raw } from "./lib.mjs";

const accumulatorTypes = parseAbiParameters("bytes32,uint64,uint8,bytes32,bytes32,bytes32,bytes32");

export function requireSequence(expected, actual) {
  if (actual !== expected) throw Error(actual > expected
    ? `Missing executor sequences ${expected}–${actual - 1}; waiting for verified operation data`
    : `Out-of-order executor sequence ${actual}; expected ${expected}`);
}

export async function importCheckpoint(file, state, save, engine, read) {
  if (!fs.existsSync(file)) return;
  const {block, previousSeq, previousAccumulator, operations} = JSON.parse(fs.readFileSync(file));
  assert(Number.isSafeInteger(block) && block > 0 && Number.isSafeInteger(previousSeq));
  const first = Number(await read("seq", [], block - 1)) + 1;
  const last = Number(await read("seq", [], block));
  assert(first === previousSeq + 1 && operations.length === last - first + 1 && operations.length > 0);
  let accumulator = await read("accAt", [BigInt(previousSeq)], block);
  assert.equal(accumulator, previousAccumulator);
  const bySeq = new Map(state.ops.map(op => [op.seq, op]));
  const handles = {...state.handles};
  for (const [i, op] of operations.entries()) {
    requireSequence(first+i, op.seq);
    assert.equal(op.block, block);
    assert(OPS.includes(op.op) && /^0x[0-9a-f]{64}$/.test(op.digest));
    accumulator = keccak256(encodeAbiParameters(accumulatorTypes,
      [accumulator, BigInt(op.seq), OPS.indexOf(op.op), op.a, op.b, op.c, op.result]));
    const [committed, produced] = await Promise.all([
      read("accAt", [BigInt(op.seq)], block), read("producedBy", [op.result], block),
    ]);
    assert.equal(accumulator, committed); assert.equal(produced, BigInt(op.seq));
    const digestOf = handle => { assert(handles[handle], "Missing operand " + handle); return handles[handle]; };
    let digest;
    if (op.op === "input") {
      assert((await engine.request({cmd:"has", digest:raw(op.a)})).has);
      digest = op.a;
    } else {
      digest = hx((await engine.request(engineRequestFor(op, digestOf))).digest);
    }
    assert.equal(digest, op.digest, "Re-evaluation differs at " + op.seq);
    const row = { seq:op.seq, op:op.op, a:op.a, b:op.b, c:op.c, result:op.result, digest, posted:digest, block };
    if (bySeq.has(op.seq)) assert.deepEqual(bySeq.get(op.seq), row);
    if (handles[op.result]) assert.equal(handles[op.result], raw(digest));
    bySeq.set(op.seq, row); handles[op.result] = raw(digest);
  }
  state.ops = [...bySeq.values()].sort((a,b) => a.seq-b.seq);
  state.handles = handles;
  save();
  fs.renameSync(file, file + ".applied");
}
