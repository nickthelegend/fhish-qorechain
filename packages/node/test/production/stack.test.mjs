// MIT · Copyright (c) 2026 Nivesh Gajengi
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { envelopeFromText, open as openSeal } from "@qorechain/qoreseal";
import { decodeFunctionData, parseAbi, decodeAbiParameters } from "viem";
import { challengeDifference } from "../../src/auto-challenge.mjs";
import { scan } from "../../src/watchtower.mjs";
import { abi, chainIndex, clients, leaf, merkleRoot, verifyProof } from "../../src/lib.mjs";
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
      const amount = who === "alice" && i === 0 ? (1n << 64n) - 1n : regular;
      const input = await s.sdk[who].input(s.dep.token, amount);
      prepared[who].push([s.users[other].account.address, input.handle, input.proof]);
      if (amount === regular) { expected[who] -= amount; expected[other] += amount; }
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
  await assert.rejects(s.pub.simulateContract({ account: a.account, address: s.dep.oracle,
    abi: abi("FhishDecryptionOracle"), functionName: "confirmDelivery", args: [request.id, recovered.envelopes] }),
  /unknown or confirmed/);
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
    token: async ({ cashA, bob }) => {
      const owner = s.users.alice.account.address;
      const until = (await s.pub.getBlock()).timestamp + 20n;
      await cashA.operator(bob, until);
      assert.equal(await cashA.read("isOperator", [owner, bob]), true);
      const remaining = until - (await s.pub.getBlock()).timestamp;
      await s.mine(Number(remaining - 1n));
      // eth_call on this devchain runs in the next block, exactly at the exclusive deadline.
      assert.equal((await s.pub.getBlock()).timestamp + 1n, until);
      assert.equal(await cashA.read("isOperator", [owner, bob]), false);
    },
    losingBid: 41, // deposit is 40; the losing bidder still gets the entire deposit back
    payroll: async ({ A, payroll }) => {
      const run = "0x" + "00".repeat(32);
      await simulate("PrivatePayroll", payroll, "pay", [run, [], []], /invalid pay run/);
      const rc = await A.payroll(payroll).pay(run, [{ employee: s.users.bob.account.address, salary: (1n << 64n) - 1n }]);
      const [slip] = events(rc, "PrivatePayroll", payroll, "Payslip");
      await s.settled();
      assert.equal((await A.decrypt(slip.paid)).value, 0n);
    },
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
    const posted = index.batches.filter(b => b.toSeq > before);
    assert.equal(posted[0].fromSeq, before + 1);
    assert.equal(posted.at(-1).toSeq, before + n);
    const receipts = [];
    for (const b of posted) {
      const rc = await s.pub.getTransactionReceipt({ hash: b.tx });
      assert.equal(rc.status, "success");
      assert.ok(rc.gasUsed <= cap);
      receipts.push({ leaves: b.toSeq - b.fromSeq + 1, gas: Number(rc.gasUsed) });
    }
    await s.crash("coprocessor");
    return receipts;
  }

  // Large Merkle batches incur EVM memory expansion. Use real receipts to correct the
  // next estimate, and keep a bracket if the relayer had to split an oversized range.
  let [low] = await batch(1);
  let high;
  let n = 201;
  const trials = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    const receipts = await batch(n);
    trials.push({ requested: n, receipts });
    const best = receipts.reduce((a, b) => a.gas > b.gas ? a : b);
    if (BigInt(best.gas) * 100n >= cap * 90n) {
      t.diagnostic(JSON.stringify({ leaves: best.leaves, gasUsed: best.gas, blockGasLimit: Number(cap),
        utilizationPercent: Number(BigInt(best.gas) * 10000n / cap) / 100, trials }));
      return;
    }
    if (receipts.length > 1) high = n;
    const previous = low;
    if (best.leaves > low.leaves) low = best;
    if (high !== undefined) {
      assert.ok(high - low.leaves > 1, "no remaining batch size between the measured bounds");
      n = Math.floor((low.leaves + high) / 2);
    } else {
      const marginal = (low.gas - previous.gas) / (low.leaves - previous.leaves);
      assert.ok(Number.isFinite(marginal) && marginal > 0);
      n = low.leaves + Math.max(1, Math.floor((Number(cap) * 0.94 - low.gas) / marginal));
    }
  }
  assert.fail("no single mined batch reached 90% of block gas: " + JSON.stringify(trials));
});

for (const automated of [false,true]) test(automated ? "automated challenger" : "watchtower", async t => {
  const s = await stack(t);
  const a = s.users.alice.account;
  const executor = s.sdk.alice.contract("FhishExecutor", s.dep.executor);
  const settlement = s.sdk.alice.contract("FhishSettlement", s.dep.settlement);
  const signedInputs = [];
  for (const value of [17, 12]) {
    const input = await s.sdk.alice.input(a.address, value);
    const rc = await executor.write("verifyInput", [input.handle, a.address, input.proof]);
    signedInputs.push({ ...input, result: events(rc, "FhishExecutor", s.dep.executor, "FheOp")[0].result });
  }
  await s.settled();
  const seq = Number(await s.seq()) + 1;
  await s.crash("coprocessor");
  // Use the project's built-in correctness drill in this disposable deployment.
  await s.start("coprocessor", { corruptSeq: seq });
  await executor.write("max", signedInputs.map(i => i.result));
  await waitFor("disputed result posted", async () => Number(await s.next()) > seq);
  const scanFixture = { network: "local", deployment: s.dep, dataDir: s.dir, coprocessorUrl: s.relayer };
  const watcher = s.dep.roles.watcher;
  const before = await s.pub.getBalance({ address: watcher });
  const bond = await settlement.read("coprocessorBond");
  const report = await scan({ ...scanFixture, challenge: !automated, privateKey: s.keys.watcher });
  assert.deepEqual(report.unavailable, []);
  assert.deepEqual(report.mismatches.map(m => m.seq), [seq]);
  let [challenge] = report.challenges;
  if (automated) {
    const [mismatch] = report.mismatches;
    const posting = (await chainIndex(s.pub,s.dep)).batches[mismatch.batch];
    const options = {pub:s.pub, deployment:{...s.dep,automatedChallenger:{address:watcher}},
      difference:{...mismatch,postingTx:posting.tx}};
    const preview = await challengeDifference(options);
    assert.equal(preview.status,"dry-run");
    assert.equal(await settlement.read("challengeCount"),0n);
    challenge = await challengeDifference({...options,wallet:clients("local",s.keys.watcher).wallet});
    assert.equal(challenge.status,"confirmed");
    assert.equal((await challengeDifference(options)).status,"window closed");
    t.diagnostic(JSON.stringify({network:"fhish-devchain",chainId:s.dep.chainId,settlement:s.dep.settlement,watcher,preview,challenge}));
  } else assert.deepEqual(report.challenges.map(c => c.status), ["success"]);
  const ruling = await waitFor("committee ruling", async () => {
    const c = await settlement.read("challenges", [0n]);
    return c[6] && c;
  });
  assert.equal(ruling[7], true);
  const rc = await s.pub.getTransactionReceipt({ hash: challenge.tx });
  assert.equal(await s.pub.getBalance({ address: watcher }) - before, bond - rc.gasUsed * rc.effectiveGasPrice);
  assert.equal((await settlement.read("batches", [BigInt(challenge.batch)]))[6], 3);
  await s.settled();
  const rescanned = await scan(scanFixture);
  assert.deepEqual(rescanned.mismatches, []);
  assert.deepEqual(rescanned.unavailable, []);
  assert.equal(rescanned.ok, seq);

  // Verify domain separation through the devchain precompile against the actual mined signature.
  const index = await chainIndex(s.pub, s.dep);
  const batch = index.batches.at(-1);
  const tx = await s.pub.getTransaction({ hash: batch.tx });
  const { args: [, results, digests, publicKey, signature] } = decodeFunctionData({ abi: abi("FhishSettlement"), data: tx.input });
  const acc = await executor.read("accAt", [BigInt(batch.toSeq)]);
  const message = (id, root) => settlement.read("batchDigest", [BigInt(id), BigInt(batch.fromSeq), BigInt(batch.toSeq), acc, root]);
  const pqc = parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]);
  const verifies = (key, sig, digest) => s.pub.readContract({ address: "0x0000000000000000000000000000000000000a01",
    abi: pqc, functionName: "pqcVerify", args: [key, sig, digest] });
  assert.equal(await verifies(publicKey, signature, await message(batch.id, batch.root)), true);
  assert.equal(await verifies(publicKey, signature, await message(batch.id + 1, batch.root)), false);
  const input = signedInputs[0];
  const [digest, pk, sig] = decodeAbiParameters([{type:"bytes32"},{type:"bytes"},{type:"bytes"}], input.proof);
  const inputMessage = user => executor.read("inputAttestationDigest", [input.handle, digest, user, a.address]);
  assert.equal(await verifies(pk, sig, await inputMessage(a.address)), true);
  assert.equal(await verifies(pk, sig, await inputMessage(s.users.bob.account.address)), false);
  assert.equal(results.length, digests.length);
  t.diagnostic(JSON.stringify({ challengedSeq: seq, rechecked: rescanned.ok, slashedWei: String(bond) }));
});
