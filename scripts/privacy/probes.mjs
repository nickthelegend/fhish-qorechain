// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";
import { encryptWasm } from "../../packages/node/src/client.mjs";
import { abi, Engine } from "../../packages/node/src/lib.mjs";
import { hash, read, ROOT, wasm } from "./common.mjs";

export function custody(network) {
  const dir = path.join(ROOT, ".data", network, "keys");
  const nodes = [0, 1, 2].map((node) => {
    const exists = (f) => fs.existsSync(path.join(dir, "node" + node, f));
    return {
      node,
      sealedShares: exists("shares.sealed"),
      openingSeed: exists("kem.seed"),
      plaintextShares: exists("shares.json"),
    };
  });
  return {
    keySetId: read(path.join(dir, "tfhe/key_set.json")).key_set_id,
    clientKeyFile: fs.existsSync(path.join(dir, "tfhe/client_key.bin")),
    nodes,
    machineSeparation: nodes.filter((n) => n.plaintextShares || n.sealedShares && n.openingSeed).length >= 2
      ? "FAIL"
      : "UNVERIFIED",
  };
}
export async function encryption(network, pub, dep, tmp) {
  const keys = path.join(ROOT, ".data", network, "keys/tfhe"),
    pk = fs.readFileSync(path.join(keys, "public_key.bin"));
  const store = fs.mkdtempSync(path.join(tmp, "inputs-")),
    evalr = new Engine({ keys, store, name: "privacy-evaluator" });
  const maximum = (1n << 64n) - 1n, probes = [], digests = new Set(), sizes = new Set(), inputs = [];
  await evalr.start();
  try {
    // Randomize within each balanced pair. Fit a threshold only on the first half.
    for (let i = 0; i < 8; i++) await encryptWasm(wasm, pk, 5, i % 2 ? maximum : 0n);
    for (let i = 0; i < 100; i++) {
      const order = randomInt(2) ? [0, 1] : [1, 0];
      for (const cls of order) {
        const start = performance.now(), ct = await encryptWasm(wasm, pk, 5, cls ? maximum : 0n);
        const ms = performance.now() - start, bytes = Buffer.from(ct.slice(2), "hex");
        probes.push({ cls, ms });
        digests.add(hash(bytes));
        sizes.add(bytes.length);
        if (inputs.length < 4 && cls === 1) {
          const r = await evalr.request({ cmd: "input", ty: 5, list: ct });
          const handle = await pub.readContract({
            abi: abi("FhishExecutor"),
            address: dep.executor,
            functionName: "inputHandleOf",
            args: ["0x" + r.digest, dep.roles.alice, dep.token, 5],
          });
          inputs.push({ handle, digest: r.digest, compactSha256: hash(bytes) });
        }
      }
    }
    const fit = probes.slice(0, 100), test = probes.slice(100);
    let best = { correct: -1 };
    for (const row of fit) {
      for (const above of [true, false]) {
        const correct = fit.filter((p) => Number((p.ms > row.ms) === above) === p.cls).length;
        if (correct > best.correct) best = { correct, cut: row.ms, above };
      }
    }
    const correct = test.filter((p) => Number((p.ms > best.cut) === best.above) === p.cls).length;
    const quant = (c) => {
      const a = probes.filter((p) => p.cls === c).map((p) => p.ms).sort((a, b) => a - b);
      return { n: a.length, p50: a[49], p95: a[94], min: a[0], max: a.at(-1) };
    };
    const added = await evalr.request({ cmd: "op", op: "add", a: inputs[0].digest, b: inputs[1].digest });
    await assert.rejects(evalr.request({ cmd: "partial", digest: added.digest }), /no key shares/);
    await assert.rejects(evalr.request({ cmd: "decrypt_ck", digest: added.digest }), /no client key/);
    assert.equal(digests.size, probes.length);
    assert.equal(new Set(inputs.map((x) => x.handle)).size, inputs.length);
    return {
      compactDistinct: digests.size,
      compactBytes: [...sizes],
      equalMaxInputs: inputs,
      scope: "WASM encrypt + serialize wall clock on this client",
      zeroMs: quant(0),
      maxMs: quant(1),
      heldOut: {
        tested: test.length,
        correct,
        cutMs: best.cut,
        abovePredictsMax: best.above,
        flagAtCorrect: 63,
        flagged: correct >= 63,
      },
      evaluator: { addDigest: added.digest, partialRefused: true, directDecryptRefused: true },
    };
  } finally {
    evalr.stop();
    fs.rmSync(store, { recursive: true, force: true });
  }
}

export async function gatewayProbe(url, encrypt, dep) {
  const { submitInput } = await import("../../packages/node/src/client.mjs");
  const groups = [[], []],
    widths = [new Set(), new Set()],
    expanded = [new Set(), new Set()],
    handles = new Set();
  const train = [], heldout = [];
  for (let i = 0; i < 24; i++) {
    for (const cls of randomInt(2) ? [0, 1] : [1, 0]) {
      const list = await encrypt(5, cls ? (1n << 64n) - 1n : 0n, dep.roles.alice, dep.token);
      const start = performance.now();
      const result = await submitInput(url, { ty: 5, list, user: dep.roles.alice, app: dep.token });
      const ms = performance.now() - start;
      widths[cls].add((list.length - 2) / 2);
      expanded[cls].add(result.bytes);
      handles.add(result.handle);
      groups[cls].push(ms);
      (i < 12 ? train : heldout).push({ cls, ms });
    }
  }
  let winner = { correct: -1 };
  for (const point of train) {
    for (const slower of [true, false]) {
      const correct = train.filter((p) => Number((p.ms > point.ms) === slower) === p.cls).length;
      if (correct > winner.correct) winner = { correct, cut: point.ms, slower };
    }
  }
  const correct = heldout.filter((p) => Number((p.ms > winner.cut) === winner.slower) === p.cls).length;
  function summary(values) {
    const sorted = values.toSorted((a, b) => a - b);
    return { n: sorted.length, p50: sorted[11], p95: sorted[22], max: sorted.at(-1) };
  }
  return {
    measurement: "POST /input through response parsing, mixed order within each pair",
    zeroMs: summary(groups[0]),
    maxMs: summary(groups[1]),
    compactBytes: widths.map((x) => [...x]),
    expandedBytes: expanded.map((x) => [...x]),
    distinctHandles: handles.size,
    correct,
    tested: heldout.length,
    flagAtCorrect: 19,
    flagged: correct >= 19,
    cutMs: winner.cut,
    slowerPredictsMax: winner.slower,
  };
}
