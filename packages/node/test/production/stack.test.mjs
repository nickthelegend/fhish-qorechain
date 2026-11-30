// MIT · Copyright (c) 2026 Nivesh Gajengi
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { envelopeFromText, open as openSeal } from "@qorechain/qoreseal";
import { abi, chainIndex, leaf, merkleRoot, verifyProof } from "../../src/lib.mjs";
import { openDelivery } from "../../src/client.mjs";
import { events } from "../../src/usecases/index.mjs";
import { runUseCases } from "../../src/usecases/scenarios.mjs";
import { stack, waitFor } from "./stack-fixture.mjs";

const elapsed = start => Math.round(performance.now() - start);
const token = (s, who) => s.sdk[who].contract("ConfidentialQOR", s.dep.token);
const json = async url => {
  const r = await fetch(url);
  assert.equal(r.status, 200);
  return r.json();
};
function percentiles(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  return Object.fromEntries([50, 95, 100].map(p => ["p" + p, Math.round(sorted[Math.ceil(p * sorted.length / 100) - 1])]));
}
function verifyOrder({ batches, ops }) {
  const flat = batches.flatMap(b => {
    assert.equal(b.root, merkleRoot(b.leaves.map(l => leaf(l.seq, l.result, l.digest))));
    return b.leaves;
  });
  assert.deepEqual(flat.map(l => [l.seq, l.result]), ops.map(o => [o.seq, o.result]));
  assert.equal(new Set(flat.map(l => l.result)).size, ops.length);
  assert.ok(flat.every((l, i) => l.seq === i + 1));
}

test("services", async t => {
  const s = await stack(t);
  const unit = 10n ** 12n;
  const names = ["alice", "bob"];
  for (const who of names) await token(s, who).write("wrap", [], 100n * unit);
  await s.settled();
  const base = Number(await s.seq());
  const prepared = {};
  const expected = { alice: 100n, bob: 100n };
  for (const who of names) {
    const other = who === "alice" ? "bob" : "alice";
    const regular = who === "alice" ? 1n : 2n;
    prepared[who] = [];
    for (let i = 0; i < 18; i++) {
      const amount = i === 0 ? (1n << 64n) - 1n : regular;
      const input = await s.sdk[who].input(s.dep.token, amount);
      prepared[who].push([s.users[other].account.address, input.handle, input.proof]);
      if (i > 0) { expected[who] -= amount; expected[other] += amount; }
    }
  }
  await s.crash("coprocessor");
  const started = performance.now();
  const timings = [];
  await Promise.all(names.map(async who => {
    for (const args of prepared[who]) {
      const begin = performance.now();
      const rc = await token(s, who).write("confidentialTransfer", args);
      timings.push({ begin, admission: elapsed(begin), endSeq: Number(events(rc, "FhishExecutor", s.dep.executor, "FheOp").at(-1).seq) });
    }
  }));
  const last = Number(await s.seq());
  assert.ok(last - base >= 200);
  await s.start("coprocessor");
  const inFlight = await waitFor("partially evaluated unposted batch", async () => {
    const { ops } = await json(s.relayer + "/status");
    return ops > base && ops < last && ops;
  });
  await s.crash("coprocessor");
  const stateFile = path.join(s.dir, "coprocessor/state.json");
  assert.ok(JSON.parse(fs.readFileSync(stateFile)).ops.length < inFlight);
  await s.start("coprocessor");
  const minedCrash = s.crashAtNextReceipt("coprocessor");
  await waitFor("postBatch committed with receipt still in flight", async () => Number(await s.next()) === last + 1);
  await minedCrash;
  assert.ok(JSON.parse(fs.readFileSync(stateFile)).batches.at(-1).toSeq < last);
  await s.start("coprocessor");
  await s.settled();
  const index = await chainIndex(s.pub, s.dep);
  verifyOrder(index);
  const finalHandle = index.ops.at(-1).result;
  const info = await waitFor("restored final Merkle proof", async () => {
    const r = await json(s.relayer + "/handle/" + finalHandle);
    return r.batchId != null && r;
  });
  assert.ok(verifyProof(info.proof, index.batches[info.batchId].root, leaf(info.seq, finalHandle, info.postedDigest)));
  const totalMs = elapsed(started);
  const local = JSON.parse(fs.readFileSync(stateFile));
  assert.deepEqual(local.ops.map(o => o.result), index.ops.map(o => o.result));
  t.diagnostic(JSON.stringify({ transfers: timings.length, ops: last - base, inFlight: inFlight - base,
    elapsedMs: totalMs, opsPerSec: Math.round((last - base) * 100_000 / totalMs) / 100,
    admissionMs: percentiles(timings.map(tx => tx.admission)),
    submissionToRecoveredFinalProofMs: percentiles(timings.map(tx => started + totalMs - tx.begin)) }));

  const a = s.users.alice;
  const h = await token(s, "alice").read("balanceOf", [a.account.address]);
  const oracle = s.sdk.alice.contract("FhishDecryptionOracle", s.dep.oracle);
  assert.equal(await s.read(s.dep.executor, "FhishExecutor", "isAllowed", [h, s.users.bob.account.address]), false);
  await assert.rejects(s.pub.simulateContract({ account: s.users.bob.account, address: s.dep.oracle,
    abi: abi("FhishDecryptionOracle"), functionName: "requestUserDecryption", args: [h] }), /NotAllowed/);
  const receipt = await oracle.write("requestUserDecryption", [h]);
  const request = events(receipt, "FhishDecryptionOracle", s.dep.oracle, "UserDecryptionRequested")[0];
  const read = ids => openDelivery({ ...s, ...a, handle: h, receipt, nodeUrls: ids.map(i => s.nodeUrls[i]) });
  await assert.rejects(read([0]), /only 1 node\(s\) answered/);
  const reply = await fetch(s.nodeUrls[0] + "/user-decrypt", { method: "POST", body: JSON.stringify({ id: String(request.id) }) });
  assert.equal(reply.status, 200);
  const envelope = envelopeFromText((await reply.json()).envelope);
  const open = keys => openSeal({ keys, envelope, chainId: "fhish-devchain", purpose: "fhish-user-decrypt",
    aad: new TextEncoder().encode(request.id + "|" + h + "|" + a.account.address.toLowerCase()) });
  assert.equal(JSON.parse(new TextDecoder().decode(open(a.sealKeys))).handle, h);
  assert.throws(() => open({ ...a.sealKeys, mlkemSecretKey: s.users.bob.sealKeys.mlkemSecretKey }), e => e.code === "DECRYPTION_FAILED");

  await s.crash("node0");
  const outage = await read([1, 2]);
  assert.deepEqual(outage.nodes, [1, 2]);
  assert.equal(outage.value, expected.alice);
  await s.start("node0");
  const recovered = await read([0, 2]);
  assert.deepEqual(recovered.nodes, [0, 2]);
  assert.equal(recovered.value, expected.alice);
  const bob = s.users.bob.account.address;
  const balanceB = await s.sdk.bob.decrypt(await token(s, "bob").read("balanceOf", [bob]));
  assert.equal(balanceB.value, expected.bob);
  assert.equal(balanceB.value + recovered.value, 200n);
  await oracle.write("confirmDelivery", [request.id, recovered.envelopes]);
  assert.equal(await oracle.read("deliverySigners", [request.id]), 5n);
  assert.equal(await token(s, "alice").read("wrappedWei"), 200n * unit);
  const stats = await s.pub.request({ method: "qore_devStats" });
  assert.ok(stats.pqcVerifyTrue >= timings.length);
  t.diagnostic(JSON.stringify({ balances: [String(recovered.value), String(balanceB.value)], precompileAcceptances: stats.pqcVerifyTrue }));
});

test("apps", async t => {
  const s = await stack(t);
  const checked = [];
  let start = performance.now();
  const step = name => {
    checked.push(name.split(":")[0]);
    t.diagnostic(JSON.stringify({ scenario: name, elapsedMs: elapsed(start) }));
    start = performance.now();
  };
  // Check exact Solidity reasons so gateway or signature failures cannot stand in for business validation.
  const simulate = (name, address, functionName, args, reason) => assert.rejects(s.pub.simulateContract({
    abi: abi(name), address, account: s.users.alice.account, functionName, args,
  }), reason);
  await runUseCases({ ...s, step, includeBridge: false, checks: {
    payroll: ({ payroll }) => simulate("PrivatePayroll", payroll, "pay", ["0x" + "00".repeat(32), [], []], /invalid pay run/),
    auction: ({ auction }) => simulate("SealedAuction", auction, "close", [], /cannot close/),
  } });
  assert.equal(checked.length, 11); // nine named apps, the native converter, and deployment inventory
  const stats = await s.pub.request({ method: "qore_devStats" });
  t.diagnostic(JSON.stringify({ scenarios: 10, operations: Number(await s.seq()), precompileAcceptances: stats.pqcVerifyTrue }));
});

test("gas", async t => {
  const s = await stack(t, { nodes: false });
  const address = (await s.sdk.alice.deploy("LoadOps", [])).contractAddress;
  const load = s.sdk.alice.contract("LoadOps", address);
  const cap = (await s.pub.getBlock()).gasLimit;
  async function batch(n) {
    const before = Number(await s.seq());
    for (let done = 0; done < n; done += 220) {
      await load.write("record", [s.dep.executor, Math.min(220, n - done)]);
    }
    await s.start("coprocessor");
    await s.settled();
    const index = await chainIndex(s.pub, s.dep);
    verifyOrder(index);
    const last = index.batches.at(-1);
    assert.equal(last.fromSeq, before + 1);
    assert.equal(last.toSeq - before, n);
    const { gasUsed } = await s.pub.getTransactionReceipt({ hash: last.tx });
    assert.ok(gasUsed <= cap);
    await s.crash("coprocessor");
    return gasUsed;
  }
  // Measure overhead and marginal cost on this deployment before selecting the final honest batch.
  const one = await batch(1);
  const sample = await batch(201);
  const marginal = (sample - one) / 200n;
  const n = Number((cap * 93n / 100n - one) / marginal);
  assert.ok(n > 201);
  const gas = await batch(n);
  t.diagnostic(JSON.stringify({ calibrationGas: [Number(one), Number(sample)], leaves: n, gasUsed: Number(gas),
    blockGasLimit: Number(cap), utilizationPercent: Number(gas * 10000n / cap) / 100 }));
  assert.ok(gas * 100n >= cap * 90n, "settled batch must consume at least 90% of block gas");
});
