// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { bankSend, evmToQor, identity, nativeTx, registerSigner } from "./chain.mjs";
import { grantUqor, settlementUqor, refillFee, registrationFee, slotsFor, reserveAfter } from "./budget.mjs";
import { openJournal, journalEntry } from "./journal.mjs";
import { db, manifest, refillAccount, today } from "./pool.mjs";
import { prepareAccount } from "./prepare.mjs";
import { openWallet } from "./wallet.mjs";

process.umask(0o077);
const deployment = manifest(), state = "/refill-state";
const lock = new DatabaseSync(state + "/worker-lock.sqlite");
const ledger = openJournal(state + "/refills.sqlite");
ledger.exec(`CREATE TABLE IF NOT EXISTS grants(slot TEXT PRIMARY KEY, day TEXT NOT NULL UNIQUE,
  address TEXT, amount INTEGER, tx TEXT, prepared INTEGER DEFAULT 0)`);
let wallet, phase, balanceUqor;

function report(state) {
  const last = ledger.prepare("SELECT day, address, amount, tx, prepared FROM grants WHERE tx IS NOT NULL ORDER BY day DESC LIMIT 1").get();
  const data = { state, checkedAt: new Date().toISOString(), wallet: wallet?.account.address ?? null, balanceUqor: balanceUqor ?? null, lastRefill: last ?? null };
  if (state === "error") data.stage = phase;
  db.prepare("INSERT OR REPLACE INTO refill_health VALUES(1,?)").run(JSON.stringify(data));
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
    const tx = await nativeTx(wallet, messages, { journal, maxFee: refillFee, memo });
    ledger.prepare("UPDATE grants SET tx=? WHERE slot=?").run(tx, grant.slot);
    console.log("Confirmed Diana refill", grant.day, row.address, amount, tx);
  }
  phase = "account_preparation";
  await prepareAccount(row, deployment);
  ledger.prepare("UPDATE grants SET prepared=1 WHERE slot=?").run(grant.slot);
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
    balanceUqor = String(await wallet.pub.getBalance({ address: wallet.account.address }) / 10n**12n);
    // A day can hold several slots. Each slot name is also its unique pool key.
    const day = today(), slots = slotsFor(day);
    for (const slot of slots) ledger.prepare("INSERT OR IGNORE INTO grants(slot,day) VALUES(?,?)").run(slot, slot);
    const pending = ledger.prepare("SELECT * FROM grants WHERE prepared=0 ORDER BY day").all();
    if (pending.length) {
      phase = "registration";
      await registerSigner(wallet, {
        maxFee: registrationFee, journal: journalEntry(ledger, "register", wallet.cosmos),
      });
      let preparationFailed = false;
      for (const grant of pending) {
        phase = "account_funding";
        try { await processGrant(grant); }
        catch (e) {
          if (phase !== "account_preparation") throw e;
          preparationFailed = true;
        }
      }
      if (preparationFailed) {
        phase = "account_preparation";
        throw Error("An account still needs preparation");
      }
      balanceUqor = String(await wallet.pub.getBalance({ address: wallet.account.address }) / 10n**12n);
    }
    const reserve = reserveAfter(day);
    if (BigInt(balanceUqor) < BigInt(reserve)) report("low_reserve");
    else report(slots.length ? "ok" : "finished");
  } catch {
    report("error");
    throw Error("Refill deferred at " + phase);
  } finally { lock.exec("ROLLBACK"); }
}

const once = process.argv.includes("--once");
do {
  // A stuck RPC must not prevent tomorrow's tick. Compose restarts this worker.
  const deadline = setTimeout(() => process.exit(1), 4 * 60000);
  try { await tick(); }
  catch (e) {
    console.error("Refill unavailable", e.message.startsWith("Refill deferred at ") ? phase : "worker lock or storage");
    if (once) process.exitCode = 1;
  }
  finally { clearTimeout(deadline); }
  if (!once) await sleep(5 * 60000);
} while (!once);
