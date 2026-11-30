// Browser encryption works with the engine: Zama's tfhe 1.8.2 WASM (node-tfhe is the same build for Node) encrypts
// under the network's compact public key, and the tfhe-rs 1.8.2 engine expands and evaluates it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as wasm from "node-tfhe";
import { Engine, engineBinary } from "../src/lib.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-wasm-"));
const LIMIT = 1n << 30n;
let engine;

before(async () => {
  execFileSync(engineBinary(), ["keygen", "--out", path.join(dir, "keys"), "--keep-client-key"]);
  engine = new Engine({ keys: path.join(dir, "keys"), store: path.join(dir, "ct"), name: "wasm-test" });
  engine.args.push("--client-key", path.join(dir, "keys", "client_key.bin"));
  await engine.start();
});
after(() => {
  engine?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

function wasmEncrypt(value) {
  const pk = wasm.TfheCompactPublicKey.safe_deserialize(new Uint8Array(fs.readFileSync(path.join(dir, "keys", "public_key.bin"))), LIMIT);
  const b = wasm.CompactCiphertextList.builder(pk);
  b.push_u64(value);
  return "0x" + Buffer.from(b.build().safe_serialize(LIMIT)).toString("hex");
}

test("a WASM-encrypted u64 expands, computes and decrypts in the engine", async () => {
  const x = await engine.request({ cmd: "input", ty: 5, list: wasmEncrypt(41_000n) });
  const y = await engine.request({ cmd: "input", ty: 5, list: wasmEncrypt(1_000n) });
  const sum = await engine.request({ cmd: "op", op: "add", a: x.digest, b: y.digest });
  assert.equal((await engine.request({ cmd: "decrypt_ck", digest: sum.digest })).value, "42000");
  const triple = await engine.request({ cmd: "op", op: "mulscalar", a: x.digest, scalar: "3" });
  assert.equal((await engine.request({ cmd: "decrypt_ck", digest: triple.digest })).value, "123000");
});

test("the engine refuses a list holding something other than one value of the declared type", async () => {
  await assert.rejects(engine.request({ cmd: "input", ty: 0, list: wasmEncrypt(5n) }), /expand a FheBool while a FheUint64 is stored/);
});
