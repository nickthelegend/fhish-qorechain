// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import * as wasm from "node-tfhe";
import { Engine, ROOT } from "../../src/lib.mjs";
import { openNodeShares } from "../../src/custody.mjs";
import { encryptWasm } from "../../src/client.mjs";

export function scratch(prefix) {
  const base = path.join(ROOT, ".data");
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

export async function startEngines() {
  const store = scratch("production-engine-");
  const material = path.join(ROOT, ".data/local/keys");
  const keys = path.join(material, "tfhe");
  const fleet = [];
  async function spawnEngine(options) {
    const engine = new Engine({ keys, store, ...options });
    fleet.push(engine);
    await engine.start(options.nodeIndex === undefined ? undefined : openNodeShares("local", options.nodeIndex, path.join(material, "node" + options.nodeIndex)));
    return engine;
  }
  async function close() {
    await Promise.all(fleet.map(async engine => {
      const p = engine.proc;
      if (!p?.pid || p.exitCode !== null || p.signalCode !== null) return;
      const exit = once(p, "exit");
      engine.stop();
      await exit;
    }));
    fs.rmSync(store, { recursive: true, force: true });
  }
  try {
    const pk = fs.readFileSync(path.join(keys, "public_key.bin"));
    const evaluator = await spawnEngine({ name: "evaluator" });
    const nodes = [];
    for (let i = 0; i < 3; i++) {
      nodes.push(await spawnEngine({ lazy: true, name: "threshold-" + i, nodeIndex: i }));
    }
    async function encrypted(value, ty = 5) {
      const list = await encryptWasm(wasm, pk, ty, value);
      return (await evaluator.request({ cmd: "input", ty, list })).digest;
    }
    async function partials(digest, ids) {
      const shares = {};
      for (const i of ids) {
        const r = await nodes[i].request({ cmd: "partial", digest });
        assert.equal(r.node, i);
        for (const p of r.partials) shares[p.share] ??= p.values;
      }
      return shares;
    }
    async function open(digest, ids = [0, 1]) {
      const result = await evaluator.request({ cmd: "combine", digest, partials: await partials(digest, ids) });
      return BigInt(result.value);
    }
    return { store, evaluator, encrypted, open, partials, close, spawnEngine };
  } catch (err) { await close(); throw err; }
}
