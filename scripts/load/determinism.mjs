// MIT · Copyright (c) 2026 Nivesh Gajengi
// Exchange only this public test vector. Each evaluator uses its already-provisioned server key.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { Engine, engineBinary, ROOT } from "../../packages/node/src/lib.mjs";

const [mode, file] = process.argv.slice(2);
if (!["vector-create", "vector-check"].includes(mode) || !file) throw new Error("supply vector-create or vector-check and a vector file path");
const keys = process.env.FHISH_PUBLIC_TFHE_DIR ?? path.join(ROOT, ".data/local/keys/tfhe");
const keySet = JSON.parse(fs.readFileSync(path.join(keys, "key_set.json"))).key_set_id;
const create = mode === "vector-create";
const vector = create ? {
  version: 1, keySet, origin: [os.platform(), os.arch()],
  inputs: ["18446744073709551615", "1"].map(value => execFileSync(engineBinary(),
    ["encrypt", "--keys", keys, "--ty", "5", "--value", value], { encoding: "utf8" }).trim()),
} : JSON.parse(fs.readFileSync(file));
assert.equal(vector.version, 1);
assert.equal(vector.keySet, keySet, "both hosts need the same TFHE server key set");
assert.equal(vector.inputs.length, 2);
fs.mkdirSync(path.join(ROOT, ".data"), { recursive: true });
const store = fs.mkdtempSync(path.join(ROOT, ".data/production-vector-"));
const e = new Engine({ keys, store });
try {
  await e.start();
  const results = {};
  async function run(name, command) {
    const result = await e.request(command);
    results[name] = result.digest;
    return result.digest;
  }
  const a = await run("first", { cmd: "input", ty: 5, list: vector.inputs[0] });
  const b = await run("second", { cmd: "input", ty: 5, list: vector.inputs[1] });
  for (const op of ["add", "sub", "max", "eq", "le"]) await run(op, { cmd: "op", op, a, b });
  await run("select", { cmd: "op", op: "select", a: results.le, b: results.max, c: results.sub });
  await run("mulscalar", { cmd: "op", op: "mulscalar", a: results.select, scalar: "3" });
  if (create) fs.writeFileSync(file, JSON.stringify({ ...vector, results }) + "\n", { flag: "wx" });
  else assert.deepEqual(results, vector.results, "serialized ciphertext digests differ");
  console.log(JSON.stringify({ mode, origin: vector.origin, evaluator: [os.platform(), os.arch()], digests: Object.keys(results).length }));
} finally {
  if (e.proc?.pid && e.proc.exitCode === null && e.proc.signalCode === null) {
    const exit = once(e.proc, "exit");
    e.stop();
    await exit;
  }
  fs.rmSync(store, { recursive: true, force: true });
}
