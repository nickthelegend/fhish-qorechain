// MIT · Copyright (c) 2026 Nivesh Gajengi
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  allowance, canSpend, dailyCap, fundingFee, initGrants, maxRefillCost,
  nextRefill, reserveUqor, targetReady, usedToday,
} from "./budget.mjs";
import { openJournal, journalEntry } from "./journal.mjs";
import { openWallet, sealWallet } from "./wallet.mjs";

function grants(t) {
  const ledger = openJournal(":memory:");
  t.after(() => ledger.close());
  initGrants(ledger);
  return ledger;
}

const day = "2026-12-02", balance = 15347408;
function finish(ledger, decision, utcDay = day) {
  ledger.prepare("UPDATE grants SET prepared=1, completedUtc=? WHERE slot=?").run(utcDay, decision.grant.slot);
}

test("keep-ready restores only the shortfall and counts the six existing December 2 accounts", t => {
  const ledger = openJournal(":memory:");
  t.after(() => ledger.close());
  ledger.exec(`CREATE TABLE grants(slot TEXT PRIMARY KEY, day TEXT NOT NULL UNIQUE,
    address TEXT, amount INTEGER, tx TEXT, prepared INTEGER DEFAULT 0)`);
  for (let i = 1; i <= 6; i++) {
    const slot = i === 1 ? day : day + "#" + i;
    ledger.prepare("INSERT INTO grants(slot,day,prepared) VALUES(?,?,1)").run(slot, slot);
  }
  initGrants(ledger);
  for (let ready = 0; ready < 3; ready++) {
    const decision = nextRefill(ledger, day, ready, balance);
    assert.equal(decision.grant.slot, day + "#" + (7 + ready));
    assert.equal(nextRefill(ledger, day, ready, balance).grant.slot, decision.grant.slot);
    finish(ledger, decision);
  }
  assert.equal(targetReady, 3);
  assert.deepEqual(nextRefill(ledger, day, 3, balance), { state: "ok" });
  assert.equal(usedToday(ledger, day), 9);
  for (let n = 10; n <= 12; n++) {
    const decision = nextRefill(ledger, day, 2, balance);
    assert.equal(decision.grant.slot, day + "#" + n);
    finish(ledger, decision);
  }
  assert.deepEqual(nextRefill(ledger, day, 2, balance), { state: "daily_cap" });
  assert.equal(usedToday(ledger, day), 12);
  assert.equal(nextRefill(ledger, "2026-12-03", 2, balance).grant.slot, "2026-12-03");
});

test("reserve covers the grant and maximum bank fee before reserving, and permits confirmed recovery", t => {
  const ledger = grants(t), threshold = 2355000;
  assert.equal(reserveUqor, 2000000);
  assert.equal(maxRefillCost, 355000);
  assert.equal(canSpend(threshold - 1, maxRefillCost), false);
  assert.deepEqual(nextRefill(ledger, day, 0, threshold - 1), { state: "low_reserve" });
  assert.equal(usedToday(ledger, day), 0);
  const first = nextRefill(ledger, day, 0, threshold);
  assert.equal(first.grant.slot, day);
  assert.equal(nextRefill(ledger, day, 0, reserveUqor).state, "low_reserve");
  // A saved transaction may already be on Diana even without a local receipt.
  journalEntry(ledger, "Fhish demo refill " + day, "test").save(Buffer.from([1]));
  assert.equal(nextRefill(ledger, day, 0, reserveUqor).grant.signed, 1);
  ledger.prepare("UPDATE grants SET tx='confirmed' WHERE slot=?").run(day);
  const retry = nextRefill(ledger, day, 0, reserveUqor);
  assert.equal(retry.grant.tx, "confirmed");
  finish(ledger, retry);
  assert.equal(nextRefill(ledger, day, 1, reserveUqor).state, "low_reserve");
  assert.equal(usedToday(ledger, day), 1);
  assert.ok(allowance + fundingFee <= 6000000);
});

test("midnight recovery counts toward the new UTC day and the judging window still ends December 15", t => {
  const ledger = grants(t), last = "2026-12-15";
  assert.equal(nextRefill(ledger, "2026-12-01", 0, balance).state, "finished");
  const prior = nextRefill(ledger, "2026-12-14", 0, balance);
  assert.equal(nextRefill(ledger, last, 0, balance).grant.slot, prior.grant.slot);
  finish(ledger, prior, last);
  for (let i = 1; i < dailyCap; i++) finish(ledger, nextRefill(ledger, last, 0, balance), last);
  assert.equal(nextRefill(ledger, last, 0, balance).state, "daily_cap");
  assert.equal(nextRefill(ledger, "2026-12-16", 0, balance).state, "finished");
});

test("sealed keys retain both signer identities and reject tampering", () => {
  const key = randomBytes(32), envelope = sealWallet(key);
  const a = openWallet(key, envelope), b = openWallet(key, envelope);
  assert.equal(a.cosmos, b.cosmos);
  assert.ok(Buffer.from(a.pqc.publicKey).equals(b.pqc.publicKey));
  const bytes = Buffer.from(envelope, "base64");
  bytes[28] ^= 1;
  assert.throws(() => openWallet(key, bytes.toString("base64")));
  assert.throws(() => openWallet(randomBytes(32), envelope));
});

test("reopening the journal preserves bytes and rejects a different payee", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-journal-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const file = path.join(dir, "ledger.sqlite"), first = randomBytes(96);
  let db = openJournal(file);
  journalEntry(db, "grant", "address-A").save(first);
  db.close();
  db = openJournal(file);
  try {
    const same = journalEntry(db, "grant", "address-A");
    assert.ok(first.equals(same.save(randomBytes(96))));
    assert.ok(first.equals(same.read()));
    assert.throws(() => journalEntry(db, "grant", "address-B").read(), /different intent/);
  } finally { db.close(); }
});

test("repeated daily reservations keep the same account and start unissued", async () => {
  process.env.FHISH_DEMO_DB = ":memory:";
  const { db, refillAccount, refillHealth } = await import("./pool.mjs");
  try {
    const a = refillAccount("2026-12-06");
    assert.equal(a.address, refillAccount("2026-12-06").address);
    assert.equal(a.ready, 0);
    assert.equal(a.lease, null);
    assert.notEqual(a.address, refillAccount("2026-12-07").address);
    assert.deepEqual(refillHealth(), {state: "setup_required"});
    const checkedAt = new Date().toISOString();
    db.prepare("INSERT INTO refill_health VALUES(1,?)").run(JSON.stringify({state: "error", checkedAt}));
    assert.equal(refillHealth().state, "error");
    assert.equal(refillHealth(Date.parse(checkedAt) + 31 * 60000).state, "stale");
  } finally { db.close(); }
});
