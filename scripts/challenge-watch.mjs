// MIT · Copyright (c) 2026 Nivesh Gajengi
// Node 22+. The hosted watcher supplies replay results. Diana supplies finality and challenge transactions.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const statusUrl = process.env.FHISH_WATCHTOWER_STATUS || "https://fhish-api.201-18-198-162.sslip.io/watchtower/status";
const rpcUrl = process.env.FHISH_DIANA_RPC || "https://evm-testnet.qore.host";
const settlement = "0xc0f79c4479cc3926334d4a836080e1daade2f1aa";
const digest = /^0x[0-9a-f]{64}$/;
const word = n => BigInt(n).toString(16).padStart(64, "0");
const quantity = n => "0x" + n.toString(16);
const challenged = "0x8da6cc27f04c87d31390390b32ae72848580ac6d763e14ee8a035efa1bee79e4"; // BatchChallenged(uint256,uint256,uint64,address)

async function json(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error("HTTP " + response.status + " from " + new URL(url).hostname);
  return response.json();
}
async function rpc(method, params = []) {
  const reply = await json(rpcUrl, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (reply.error || reply.result == null) throw Error(method + ": " + (reply.error?.message ?? "missing RPC result"));
  return reply.result;
}
async function call(data, block, length) {
  const bytes = await rpc("eth_call", [{ to: settlement, data }, block]);
  assert.match(bytes, new RegExp("^0x[0-9a-f]{" + (64 * length) + "}$"), "Unexpected settlement ABI response");
  return bytes.slice(2).match(/.{64}/g).map(w => "0x" + w);
}

async function checkBatch(row, head, report) {
  const block = quantity(head);
  const id = word(row.id);
  const [fromSeq, toSeq, , , postedAt, finalAt, status] = await call("0xb32c4d8d" + id, block, 7); // batches(uint256)
  const state = ["None", "Pending", "Challenged", "Invalid"][Number(status)];
  assert.ok(state && state !== "None", "Unknown Diana batch " + row.id);
  const [isFinal] = await call("0x30501b0d" + id, block, 1); // isFinal(uint256)
  const final = BigInt(isFinal) === 1n;
  const differences = row.replay.differences.map(d => {
    assert.ok(Number.isSafeInteger(d.seq) && d.seq >= Number(fromSeq) && d.seq <= Number(toSeq), "Sequence outside batch");
    assert.ok(digest.test(d.posted) && digest.test(d.recomputed) && d.posted !== d.recomputed, "Invalid difference");
    return { batch: row.id, seq: d.seq, posted: d.posted, recomputed: d.recomputed,
      chainStatus: final ? "Finalized" : state, challengeTx: null };
  });
  report.differences.push(...differences);
  for (const d of differences) {
    if (final || row.final === true) report.alerts.push(`Finalized difference at batch ${row.id}, sequence ${d.seq} (${final ? "Diana" : "watchtower snapshot"}).`);
  }

  // The contract accepts challenges only from posting until finalAt (exclusive).
  const logs = await rpc("eth_getLogs", [{ address: settlement, topics: [challenged, "0x" + id],
    fromBlock: quantity(Number(postedAt)), toBlock: quantity(Math.min(head, Number(finalAt) - 1)) }]);
  for (const log of logs) {
    assert.ok(!log.removed && log.address.toLowerCase() === settlement && log.topics[0] === challenged &&
      log.topics[1] === "0x" + id && digest.test(log.transactionHash), "Unexpected challenge log");
    const [batch, seq, , posted] = await call("0x8f1d3776" + log.topics[2].slice(2), block, 8); // challenges(uint256)
    assert.equal(Number(batch), row.id);
    assert.equal(BigInt(seq), BigInt(log.data.slice(0, 66)));
    for (const d of differences) {
      if (d.seq === Number(seq) && d.posted === posted) d.challengeTx = log.transactionHash;
    }
  }
  for (const d of differences) {
    if (!d.challengeTx) report.alerts.push(`No matching Diana challenge transaction for batch ${row.id}, sequence ${d.seq}.`);
  }
}

async function scan(mode) {
  const report = { checkedAt: new Date().toISOString(),
    statusUrl: process.env.FHISH_WATCHTOWER_STATUS ? new URL(statusUrl).origin : statusUrl,
    rpc: new URL(rpcUrl).origin, settlement, differences: [], alerts: [] };
  try {
    const [status, chainId] = await Promise.all([json(statusUrl), rpc("eth_chainId")]);
    assert.ok(Number(chainId) === 9800 && status.chainId === 9800 && status.settlement === settlement, "Wrong Diana deployment");
    const block = await rpc("eth_blockNumber");
    const head = Number(BigInt(block));
    const [count] = await call("0x06f13056", block, 1); // batchCount()
    Object.assign(report, { chainId: 9800, block: head, indexedBlock: status.indexedBlock, batches: Number(count) });
    const coverage = [];
    let differences = 0;
    let leaves = 0;
    for (const [i, row] of status.history.entries()) {
      if (row.id !== i || !row.replay || row.replay.unavailable.length ||
          row.leaves !== row.replay.matched + row.replay.differences.length) coverage.push(i);
      leaves += row.leaves;
      if (row.replay?.differences.length) {
        differences += row.replay.differences.length;
        await checkBatch(row, head, report);
      }
    }
    report.replayedLeaves = status.matched + differences;
    if (status.finalizedDifferences > 0 && !report.alerts.some(a => a.startsWith("Finalized difference"))) {
      report.alerts.push(`Watchtower reports ${status.finalizedDifferences} finalized differences in its totals.`);
    }
    assert.ok(Number.isSafeInteger(status.indexedBlock) && head >= status.indexedBlock && head - status.indexedBlock <= 60,
      "Watchtower index is outside the latest 60 Diana blocks");
    assert.ok(coverage.length === 0 && status.history.length === report.batches && status.observedBatches === report.batches &&
      differences === status.differences && leaves === status.leaves && leaves === report.replayedLeaves &&
      status.unavailable === 0 && status.pendingLeaves === 0 && !status.lastError, "Incomplete or inconsistent replay coverage");
    if (mode) {
      if (process.env.FHISH_WATCHTOWER_STATUS || process.env.FHISH_DIANA_RPC || process.env.FHISH_RPC) {
        throw Error("Automated challenges require the pinned public endpoints");
      }
      const {challengeDiana} = await import("../packages/node/src/auto-challenge.mjs");
      report.actions = await challengeDiana(status,report.differences,mode === "--submit");
      for (const action of report.actions.filter(a => a.status === "confirmed")) {
        report.differences.find(d => d.batch === action.batch && d.seq === action.seq).challengeTx = action.tx;
        report.alerts = report.alerts.filter(a => a !== `No matching Diana challenge transaction for batch ${action.batch}, sequence ${action.seq}.`);
      }
    }
  } catch (error) {
    report.error = error.message;
  }
  report.result = report.alerts.length ? "ALERT" : report.error ? "INCOMPLETE" : "PASS";
  console.log(JSON.stringify(report, null, 2));
  return report.result === "PASS" ? 0 : 1;
}

const args = process.argv.slice(2);
const mode = args.find(a => ["--submit","--dry-run"].includes(a));
const watch = args.includes("--watch");
const scheduled = args.includes("--scheduled");
assert.ok(args.length === Number(Boolean(mode)) + Number(watch) + Number(scheduled) && !(watch && scheduled),
  "Usage: node challenge-watch.mjs [--dry-run|--submit] [--watch|--scheduled]");
const until = Date.now() + 5*60*1000;
do {
  if (await scan(mode)) process.exitCode = 1;
  if (!watch && (!scheduled || Date.now() >= until)) break;
  await delay(15000);
} while (true);
