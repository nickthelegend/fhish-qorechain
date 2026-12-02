// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { bankSend, evmToQor, identity, nativeTx, registerSigner } from "./chain.mjs";
import {
  canSpend, dailyCap, grantUqor, initGrants, maxRefillCost, nextRefill, refillFee,
  registrationFee, reserveUqor, settlementUqor, targetReady, usedToday,
} from "./budget.mjs";
import { openJournal, journalEntry } from "./journal.mjs";
import { db, manifest, refillAccount, today } from "./pool.mjs";
import { prepareAccount } from "./prepare.mjs";
import { openWallet } from "./wallet.mjs";

process.umask(0o077);
const deployment = manifest(), state = "/refill-state";
const lock = new DatabaseSync(state + "/worker-lock.sqlite");
const ledger = openJournal(state + "/refills.sqlite");
initGrants(ledger);
let wallet, phase, balanceUqor;

function report(state) {
  const last = ledger.prepare("SELECT day, address, amount, tx, prepared FROM grants WHERE tx IS NOT NULL ORDER BY rowid DESC LIMIT 1").get();
  const checkedAt = new Date().toISOString(), utcDay = checkedAt.slice(0, 10);
  const data = {
    state, checkedAt, policy: "keep-ready", targetReady, dailyCap, reserveUqor,
    utcDay, usedToday: usedToday(ledger, utcDay), wallet: wallet?.account.address ?? null,
    balanceUqor: balanceUqor ?? null, lastRefill: last ?? null,
  };
  if (state === "error") data.stage = phase;
  db.prepare("INSERT OR REPLACE INTO refill_health VALUES(1,?)").run(JSON.stringify(data));
}

async function readBalance() {
  balanceUqor = String(await wallet.pub.getBalance({ address: wallet.account.address }) / 10n**12n);
}

class RefillPaused extends Error {}

async function guardSpend(grant, cost) {
  if (usedToday(ledger, today(), grant.slot) >= dailyCap) throw new RefillPaused("daily_cap");
  await readBalance();
  if (!canSpend(balanceUqor, cost)) throw new RefillPaused("low_reserve");
}

async function processGrant(grant) {
  const row = refillAccount(grant.day);
  assert.equal(identity(row.signer, row.pq).account.address, row.address);
  let amount = grant.amount;
  if (amount === null) {
    // A fresh single-use account receives only its shortfall to the per-account ceiling.
    const balance = await wallet.pub.getBalance({address: row.address});
    const deficit = BigInt(grantUqor) * 10n**12n - balance;
    amount = deficit > 0n ? Number(deficit / 10n**12n) : 0;
    ledger.prepare("UPDATE grants SET address=?, amount=? WHERE slot=?").run(row.address, amount, grant.slot);
  } else {
    assert.equal(grant.address, row.address, "Pool and refill journal disagree");
  }
  if (!grant.tx) {
    phase = "confirmation";
    const messages = [];
    if (amount) messages.push(bankSend(wallet.cosmos, evmToQor(row.address), amount));
    if (settlementUqor) messages.push(bankSend(wallet.cosmos, evmToQor(deployment.coprocessorAccount), settlementUqor));
    if (!messages.length) throw Error("Nothing to send for " + grant.slot);
    const memo = "Fhish demo refill " + grant.slot;
    const journal = journalEntry(ledger, memo, messages);
    const tx = await nativeTx(wallet, messages, {
      journal, maxFee: refillFee, memo,
      beforeBroadcast: () => guardSpend(grant, amount + settlementUqor + refillFee),
    });
    ledger.prepare("UPDATE grants SET tx=? WHERE slot=?").run(tx, grant.slot);
    console.log("Confirmed Diana refill", grant.day, row.address, amount, tx);
  }
  phase = "account_preparation";
  await prepareAccount(row, deployment);
  ledger.prepare("UPDATE grants SET prepared=1, completedUtc=? WHERE slot=?").run(today(), grant.slot);
}

async function tick() {
  // SQLite releases the process lock even on SIGKILL. The money journal commits
  // independently so a restart can look up or rebroadcast identical signed bytes.
  lock.exec("BEGIN EXCLUSIVE");
  try {
    phase = "wallet";
    wallet ??= openWallet(fs.readFileSync("/run/secrets/refill-wrap"), process.env.FHISH_REFILL_SEALED);
    assert.ok(!Object.values(deployment.roles).some(address => address.toLowerCase() === wallet.account.address.toLowerCase()));
    phase = "balance_check";
    balanceUqor = null;
    assert.equal(await wallet.pub.getChainId(), 9800);
    await readBalance();
    const ready = db.prepare("SELECT count(*) AS n FROM accounts WHERE ready=1 AND lease IS NULL").get().n;
    const decision = nextRefill(ledger, today(), ready, balanceUqor);
    report(decision.state);
    const grant = decision.grant;
    if (!grant) return false;
    if (!grant.tx) {
      phase = "registration";
      await registerSigner(wallet, {
        maxFee: registrationFee, journal: journalEntry(ledger, "register", wallet.cosmos),
        beforeBroadcast: () => guardSpend(grant, registrationFee + maxRefillCost),
      });
    }
    phase = "account_funding";
    await processGrant(grant);
    return true;
  } catch (e) {
    if (e instanceof RefillPaused) {
      report(e.message);
      return false;
    }
    report("error");
    throw Error("Refill deferred at " + phase);
  } finally { lock.exec("ROLLBACK"); }
}

const once = process.argv.includes("--once");
for (;;) {
  // Bound each account separately. Compose restarts a worker with a stuck RPC.
  const deadline = setTimeout(() => process.exit(1), 4 * 60000);
  let prepared = false;
  try { prepared = await tick(); }
  catch (e) {
    console.error("Refill unavailable", e.message.startsWith("Refill deferred at ") ? phase : "worker lock or storage");
    if (once) process.exitCode = 1;
  }
  finally { clearTimeout(deadline); }
  if (prepared) continue;
  if (once) break;
  await sleep(30000);
}
