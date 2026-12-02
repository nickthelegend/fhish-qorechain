// MIT · Copyright (c) 2026 Nivesh Gajengi
// December 2 judging budget, run once on the deployer's workstation after Nick's top-up of the deployer.
// One hybrid-signed (ML-DSA-87 + secp256k1) native bank transaction, journaled before broadcast.
//   node deploy/demo/fund-judging.mjs [record.json]
// Keys come from the existing .env and .data seed. Only public addresses and hashes are printed.
import assert from "node:assert/strict";
import fs from "node:fs";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { readSecret } from "../../packages/node/src/lib.mjs";
import { bankSend, identity, nativeTx, evmToQor } from "./chain.mjs";
import { openJournal, journalEntry } from "./journal.mjs";

process.umask(0o077);
const dep = JSON.parse(fs.readFileSync("deployments/diana.json"));
assert.equal(dep.chainId, 9800);
const sponsor = "0x1b344e80288A2FD68256695F850a6A26379ab44D", refill = "0xd8d310D1cD47c4324f83fd6CA6F1AC6a1B6fcf64";
const plan = [
  ["Auction and Trade sponsor", sponsor, 25000000],
  ["Pay refill wallet", refill, 12000000],
  ["Committee node 0", dep.roles.node0, 1000000],
  ["Committee node 1", dep.roles.node1, 1000000],
  ["Committee node 2", dep.roles.node2, 1000000],
  ["Coprocessor", dep.roles.coprocessor, 2000000],
];
const health = await fetch("https://fhish-demo.201-18-198-162.sslip.io/health").then(r => r.json());
assert.equal(health.apps.wallets.house.address, sponsor, "The sponsor is not the apps worker's house account");
assert.equal(health.refill.wallet, refill, "The refill wallet differs from the running worker");
const deployer = identity(accountKeys("diana").deployer, Buffer.from(readSecret(".data/diana/keys/accounts/deployer.mldsa.seed"), "hex"));
assert.equal(deployer.account.address.toLowerCase(), dep.deployer.toLowerCase());
assert.equal(await deployer.pub.getChainId(), 9800);

const uqor = async address => await deployer.pub.getBalance({ address }) / 10n ** 12n;
const total = plan.reduce((n, [, , amount]) => n + amount, 0);
const before = Object.fromEntries(await Promise.all([["Deployer", dep.deployer], ...plan].map(async ([label, address]) => [label, String(await uqor(address))])));
assert.ok(BigInt(before.Deployer) > BigInt(total) + 1000000n, "The deployer cannot cover the plan and its fee");

fs.mkdirSync(".data/demo-funding", { recursive: true, mode: 0o700 });
const journal = openJournal(".data/demo-funding/judging-dec2.sqlite");
const memo = "Fhish judging budget 2026-12-02";
const messages = plan.map(([, address, amount]) => bankSend(deployer.cosmos, evmToQor(address), amount));
const tx = await nativeTx(deployer, messages, { memo, journal: journalEntry(journal, memo, messages), maxFee: 100000 });
const after = Object.fromEntries(await Promise.all([["Deployer", dep.deployer], ...plan].map(async ([label, address]) => [label, String(await uqor(address))])));
const record = { network: "diana", memo, tx, explorer: "https://explore.qore.network/tx/" + tx + "?network=testnet", signing: "hybrid ML-DSA-87 + secp256k1",
  from: dep.deployer, transfers: plan.map(([label, address, amount]) => ({ label, address, uqor: amount })), totalUqor: total,
  balancesUqorBefore: before, balancesUqorAfter: after, checkedAt: new Date().toISOString() };
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record, null, 2));
