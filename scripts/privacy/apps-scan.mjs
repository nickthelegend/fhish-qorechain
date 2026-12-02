// Search every Diana transaction of the live Auction and Trade runs for the visitor's plaintext amounts.
//   node scripts/privacy/apps-scan.mjs docs/proof/apps-privacy-scan-diana.json docs/proof/apps-browser-diana.json [more records…]
// Each value is searched as a big-endian 8-byte (uint64) and 32-byte (uint256) word at the token's six decimals,
// at every byte offset of the calldata, the log data and the log topics.
import assert from "node:assert/strict";
import fs from "node:fs";
import { clients } from "../../packages/node/src/lib.mjs";

const [output, ...inputs] = process.argv.slice(2);
assert.ok(output && inputs.length, "Usage: apps-scan.mjs <output> <record.json>…");
const { pub } = clients("diana");
assert.equal(await pub.getChainId(), 9800);
const word = (value, bytes) => BigInt(value).toString(16).padStart(bytes * 2, "0");

function hits(hex, needle) {
  const found = [];
  for (let i = hex.indexOf(needle); i !== -1; i = hex.indexOf(needle, i + 1)) if (i % 2 === 0) found.push(i / 2);
  return found;
}

async function scanTx(label, hash, values) {
  const [tx, receipt] = await Promise.all([pub.getTransaction({ hash }), pub.getTransactionReceipt({ hash })]);
  const parts = [["calldata", tx.input.slice(2).toLowerCase()], ...receipt.logs.flatMap((l, i) => [["log " + i + " data", l.data.slice(2).toLowerCase()], ...l.topics.map((t, j) => ["log " + i + " topic " + j, t.slice(2).toLowerCase()])])];
  const results = values.map(v => {
    const found = [];
    for (const bytes of [8, 32]) for (const [where, hex] of parts) for (const offset of hits(hex, word(v.units, bytes))) found.push({ bytes, where, offset });
    return { value: v.label, units: String(v.units), word8: "0x" + word(v.units, 8), word32: "0x" + word(v.units, 32), found };
  });
  return { label, hash, block: Number(receipt.blockNumber), status: receipt.status, calldataBytes: (tx.input.length - 2) / 2, logs: receipt.logs.length, results };
}

const report = { what: "Plaintext search over the Diana transactions of the live Auction and Trade demos", chainId: 9800, scannedAt: new Date().toISOString(), method: "big-endian 8-byte and 32-byte words at six decimals, every byte offset, calldata + log data + log topics", runs: [] };
for (const file of inputs) {
  const record = JSON.parse(fs.readFileSync(file));
  for (const run of record.runs.filter(r => r.view?.state === "done")) {
    const v = run.view, txs = [];
    let values;
    if (v.kind === "auction") {
      values = [{ label: "visitor bid", units: run.bidUnits }];
      const r = v.round;
      txs.push(["visitor bid", v.txs.bid], ["auction deploy", r.txs.deploy], ["lot listing", r.txs.list], ["close", r.reveal?.closeTx], ["committee reveal", r.reveal?.settledTx], ["settle", v.txs.settle], ["lot collection", v.txs.lot],
        ...r.demoBidders.map(b => [b.label + " bid", b.bid]), ...v.reads.map(x => ["private read: " + x.label, x.hash]));
    } else {
      values = [{ label: "order size", units: run.sizeUnits }, { label: "order price", units: run.priceUnits }];
      txs.push(["order", v.txs.offer], ["taker acceptance", v.txs.accept], ["fill", v.txs.fill], ...v.reads.map(x => ["private read: " + x.label, x.hash]),
        ...(v.trade.takerOpening ? [["taker private read", v.trade.takerOpening.hash]] : []));
    }
    const scanned = [];
    for (const [label, hash] of txs.filter(([, h]) => h)) scanned.push(await scanTx(label, hash, values));
    const total = scanned.reduce((n, t) => n + t.results.reduce((m, r) => m + r.found.length, 0), 0);
    report.runs.push({ source: file, flow: v.kind, account: v.address, values: values.map(x => ({ ...x, units: String(x.units) })), transactions: scanned.length, plaintextOccurrences: total, txs: scanned });
    console.log(JSON.stringify({ flow: v.kind, transactions: scanned.length, plaintextOccurrences: total }));
  }
}
// Positive control: the public deposit is a constructor argument, so the same search must find it in the deploy calldata.
const auction = inputs.flatMap(f => JSON.parse(fs.readFileSync(f)).runs).find(r => r.view?.kind === "auction" && r.view.state === "done");
if (auction) {
  const control = await scanTx("auction deploy (positive control)", auction.view.round.txs.deploy, [{ label: "public deposit", units: auction.view.round.deposit }]);
  assert.ok(control.results[0].found.some(f => f.bytes === 32 && f.where === "calldata"), "Scanner missed the public deposit");
  report.positiveControl = control;
  console.log(JSON.stringify({ control: control.results[0].found }));
}
fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
