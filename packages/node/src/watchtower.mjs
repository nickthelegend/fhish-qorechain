// The Fhish watchtower: anyone can run it, it needs no secret except an EVM key to post a bond.
//
// It reads every batch and its leaves from the chain (not from the coprocessor), re-runs every operation with its
// own tfhe-rs engine and the public server key, and compares the ciphertext digest with the one posted. Inputs are
// fetched from the coprocessor's store and accepted only if they hash to the attested digest. With --challenge it
// disputes each mismatch inside the challenge window, which freezes the batch until the committee rules.
import fs from "node:fs";
import path from "node:path";
import { Engine, ROOT, abi, chainIndex, claimFor, clients, engineRequestFor, fetchCiphertext, hx, loadDeployment, log, operandHandles, sha3hex } from "./lib.mjs";

// Re-evaluate one operation against the operand digests from its posting history.
export async function replayOperation(op, digestOf, engine, coprocessorUrl, store) {
  if (op.op === "input") {
    const file = await fetchCiphertext(coprocessorUrl, op.a, store);
    return sha3hex(fs.readFileSync(file));
  }
  for (const handle of operandHandles(op)) await fetchCiphertext(coprocessorUrl, digestOf(handle), store);
  return hx((await engine.request(engineRequestFor(op, digestOf))).digest);
}

export async function scan({ network = "local", coprocessorUrl = "http://127.0.0.1:8701", challenge = false, privateKey, engine: shared, deployment, dataDir } = {}) {
  const dep = deployment ?? loadDeployment(network);
  const dir = dataDir ?? path.join(ROOT, ".data", network);
  const { pub, wallet } = clients(network, privateKey);
  const store = path.join(dir, "watchtower", "ct");
  fs.mkdirSync(store, { recursive: true });
  const engine = shared ?? new Engine({ keys: path.join(dir, "keys", "tfhe"), store, name: "watchtower-engine" });
  if (!shared) await engine.start();
  const st = abi("FhishSettlement");
  const report = { network, at: new Date().toISOString(), batches: 0, opsChecked: 0, ok: 0, mismatches: [], challenges: [], unavailable: [] };
  try {
    const idx = await chainIndex(pub, dep);
    const digestOf = (h) => claimFor(idx, h)?.digest;
    for (const b of idx.batches) {
      if (b.status === "Invalid") continue;
      report.batches++;
      for (const l of b.leaves) {
        const op = idx.ops.find((o) => o.seq === l.seq);
        report.opsChecked++;
        let recomputed;
        try {
          recomputed = await replayOperation(op, digestOf, engine, coprocessorUrl, store);
        } catch (e) {
          report.unavailable.push({ batch: b.id, seq: l.seq, error: e.message });
          continue;
        }
        if (recomputed === l.digest) {
          report.ok++;
          continue;
        }
        const m = { batch: b.id, seq: l.seq, op: op.op, result: l.result, posted: l.digest, recomputed, status: b.status, final: b.final };
        report.mismatches.push(m);
        log("watchtower", "MISMATCH", m);
        if (challenge && b.status === "Pending" && !b.final) {
          const claim = claimFor(idx, l.result);
          const bond = await pub.readContract({ address: dep.settlement, abi: st, functionName: "challengeBond" });
          const hash = await wallet.writeContract({ address: dep.settlement, abi: st, functionName: "challenge", args: [BigInt(b.id), BigInt(l.seq), l.result, l.digest, claim.proof], value: bond, gas: 1_000_000n });
          const rc = await pub.waitForTransactionReceipt({ hash });
          report.challenges.push({ batch: b.id, seq: l.seq, tx: hash, status: rc.status });
          log("watchtower", "challenged", { batch: b.id, seq: l.seq, tx: hash, status: rc.status });
          b.status = "Challenged"; // one open challenge per batch
        }
      }
    }
  } finally {
    if (!shared) engine.stop();
  }
  return report;
}
