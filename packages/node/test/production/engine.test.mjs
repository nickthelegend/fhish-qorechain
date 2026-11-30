// MIT · Copyright (c) 2026 Nivesh Gajengi
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startEngines } from "./engine-fixture.mjs";

import { mergePartials } from "../../src/shared.mjs";

const MAX = (1n << 64n) - 1n;
let f, zero, one, max;
before(async () => {
  f = await startEngines();
  [zero, one, max] = await Promise.all([0n, 1n, MAX].map(n => f.encrypted(n)));
});
after(async () => { await f?.close(); });
const op = async (op, a, b, c) => (await f.evaluator.request({ cmd: "op", op, a, b, c })).digest;

test("all three distinct node pairs recover the same wraparound and boundary results", async () => {
  const pairs = [[0, 1], [0, 2], [1, 2]];
  async function check(digest, expected) {
    for (const pair of pairs) assert.equal(await f.open(digest, pair), expected);
  }
  await check(zero, 0n);
  await check(max, MAX);
  await check(await op("add", max, one), 0n);
  await check(await op("sub", zero, one), MAX);
  for (const [left, right, comparison, maximum] of [
    [zero, max, 1n, MAX], [max, zero, 0n, MAX], [max, max, 1n, MAX], [zero, zero, 1n, 0n],
  ]) {
    const le = await op("le", left, right);
    await check(le, comparison);
    await check(await op("select", le, one, zero), comparison);
    await check(await op("max", left, right), maximum);
  }
});

test("each single additive share and each single node fall short of threshold", async () => {
  for (const node of [0, 1, 2]) {
    const pair = await f.partials(max, [node]);
    const one = (node + 1) % 3;
    await assert.rejects(f.evaluator.request({ cmd: "combine", digest: max, partials: { [one]: pair[one] } }), /missing partial for share/);
    await assert.rejects(f.open(max, [node]), new RegExp("missing partial for share " + node));
  }
});

test("fifty dependent encrypted additions agree with uint64 plaintext arithmetic", async () => {
  let d = max;
  let value = MAX;
  for (let depth = 1; depth <= 50; depth++) {
    d = await op("add", d, one);
    value = BigInt.asUintN(64, value + 1n);
    assert.equal(await f.open(d), value, "depth " + depth);
  }
});

test("fresh same-build process reproduces the serialized arithmetic result", async () => {
  const req = { cmd: "op", op: "max", a: max, b: one };
  const first = await f.evaluator.request(req);
  const bytes = fs.readFileSync(path.join(f.store, first.digest + ".ct"));
  const otherStore = path.join(f.store, "independent");
  fs.mkdirSync(otherStore);
  for (const d of [max, one]) fs.linkSync(path.join(f.store, d + ".ct"), path.join(otherStore, d + ".ct"));
  const other = await f.spawnEngine({ store: otherStore });
  const second = await other.request(req);
  assert.equal(second.digest, first.digest);
  assert.ok(bytes.equals(fs.readFileSync(path.join(otherStore, second.digest + ".ct"))));
});

test("replicated shares agree within the smudging bound only for the same ciphertext", async () => {
  const answers = [];
  for (const node of [0, 1, 2]) answers.push({ node, partials: await f.partials(max, [node]) });
  const merged = mergePartials(answers);
  assert.equal(BigInt((await f.evaluator.request({ cmd: "combine", digest: max, partials: merged })).value), MAX);
  // Both sets of partials were produced by the real node engine over independent encrypted inputs.
  for (const node of [0, 1, 2]) {
    const different = await f.partials(one, [node]);
    for (const j of Object.keys(different)) {
      const comparison = answers.with(node, { node, partials: { ...answers[node].partials, [j]: different[j] } });
      assert.throws(() => mergePartials(comparison), /inconsistent replicated share/);
    }
  }
});
