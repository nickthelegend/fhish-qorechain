// MIT · Copyright (c) 2026 Nivesh Gajengi
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { scratch } from "./engine-fixture.mjs";

const run = promisify(execFile);
const script = fileURLToPath(new URL("../../../../scripts/load/determinism.mjs", import.meta.url));

test("a fresh evaluator reproduces every digest in a portable public ciphertext vector", async t => {
  const dir = scratch("production-vector-test-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const vector = path.join(dir, "public.json");
  for (const mode of ["vector-create", "vector-check"]) {
    const { stdout } = await run(process.execPath, [script, mode, vector]);
    const result = JSON.parse(stdout);
    assert.equal(result.mode, mode);
    assert.equal(result.digests, 9);
    assert.deepEqual(result.evaluator, [process.platform, process.arch]);
  }
});
