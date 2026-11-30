// Two separate engine processes must produce byte-identical results for the same operation: the watchtower and the
// committee depend on it. (Found in the first e2e run: without forcing tfhe-fft's algorithm, plans chosen by timing
// differed between processes and so did the ciphertext bytes.)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Engine, engineBinary } from "../src/lib.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-det-"));
let e1, e2;

before(async () => {
  execFileSync(engineBinary(), ["keygen", "--out", path.join(dir, "keys")]);
  e1 = new Engine({ keys: path.join(dir, "keys"), store: path.join(dir, "s1"), name: "e1" });
  e2 = new Engine({ keys: path.join(dir, "keys"), store: path.join(dir, "s2"), name: "e2" });
  await Promise.all([e1.start(), e2.start()]);
});
after(() => {
  e1?.stop();
  e2?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the same ops give the same digests in two processes", async () => {
  const list = execFileSync(engineBinary(), ["encrypt", "--keys", path.join(dir, "keys"), "--ty", "5", "--value", "1234567"], { encoding: "utf8" }).trim();
  const inputs = await Promise.all([e1, e2].map((e) => e.request({ cmd: "input", ty: 5, list })));
  assert.equal(inputs[0].digest, inputs[1].digest);
  const ct = inputs[0].digest;
  // copy the input into both stores (they are content-addressed, so the same file)
  const t = await Promise.all([e1, e2].map((e) => e.request({ cmd: "trivial", ty: 5, value: "1000" })));
  assert.equal(t[0].digest, t[1].digest);
  for (const op of ["add", "sub", "le", "max", "eq"]) {
    const r = await Promise.all([e1, e2].map((e) => e.request({ cmd: "op", op, a: ct, b: t[0].digest })));
    assert.equal(r[0].digest, r[1].digest, `${op} differs between processes`);
  }
  const le = await e1.request({ cmd: "op", op: "le", a: t[0].digest, b: ct });
  await e2.request({ cmd: "op", op: "le", a: t[0].digest, b: ct });
  const sel = await Promise.all([e1, e2].map((e) => e.request({ cmd: "op", op: "select", a: le.digest, b: ct, c: t[0].digest })));
  assert.equal(sel[0].digest, sel[1].digest, "select differs between processes");
  const beq = await e1.request({ cmd: "op", op: "eq", a: le.digest, b: le.digest });
  assert.equal(beq.ty, 0); // ebool eq works
});
