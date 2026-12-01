// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const receipts = [
  ["dealer-transcript-diana.json", "fhish/dealer-custody/v1", "F3E425D55453F058975DD6E02EF110B3DD886D41D5E53C5FC194759CD6B4AD28"],
  ["dealer-rehearsal-diana.json", "fhish/dealer-rehearsal/v1", "AB67090C917D182123CA82BCBAC9469CC00FE0E30661807FCF954D0489B9CFD6"],
];
const site = "https://fhish-qorechain.vercel.app/proof/";
async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(`HTTP ${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

const results = [];
try {
  const args = process.argv.slice(2);
  assert.ok(!args.length || (args.length === 1 && args[0] === "--published"), "Usage: node verify-ceremony.mjs [--published]");
  for (const [file, domain, txHash] of receipts) {
    const url = `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${txHash}`;
    const transcript = args.length ? site + file : "docs/proof/" + file;
    const row = { transcript, transaction: url };
    results.push(row);
    const bytes = args.length ? await download(transcript) : await readFile(new URL("../" + transcript, import.meta.url));
    row.sha256 = createHash("sha256").update(bytes).digest("hex");
    const { tx, tx_response: receipt } = JSON.parse(await download(url));
    assert.equal(receipt.txhash, txHash, "Unexpected transaction hash");
    assert.equal(receipt.code, 0, "Transaction failed");
    assert.ok(BigInt(receipt.height) > 0n, "Missing block height");
    row.height = receipt.height;
    row.memo = tx.body.memo;
    assert.equal(row.memo, `${domain} sha256 ${row.sha256}`, "Transcript differs from the anchored memo");
    row.result = "PASS";
  }
  console.log(JSON.stringify({ network: "qorechain-diana", result: "PASS", checks: results }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ network: "qorechain-diana", result: "FAIL", error: error.message, checks: results }, null, 2));
  process.exitCode = 1;
}
