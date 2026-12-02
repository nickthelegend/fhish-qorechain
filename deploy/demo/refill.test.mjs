// MIT · Copyright (c) 2026 Nivesh Gajengi
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { allowance, fundingFee, grantUqor, settlementUqor, refillFee, slotFor, slotsFor, reserveAfter, scheduledSlots, scheduleBalanceUqor } from "./budget.mjs";
import { openJournal, journalEntry } from "./journal.mjs";
import { openWallet, sealWallet } from "./wallet.mjs";

test("the December 2 schedule fits inside the refill wallet balance", () => {
  const grants = new Set();
  for (let n = 1; n <= 31; n++) for (const slot of slotsFor("2026-12-" + String(n).padStart(2, "0"))) grants.add(slot);
  assert.equal(grants.size, 32);
  assert.equal(scheduledSlots, 32);
  assert.deepEqual(slotsFor("2026-12-01"), []);
  assert.deepEqual(slotsFor("2026-12-02"), ["2026-12-02", "2026-12-02#2", "2026-12-02#3", "2026-12-02#4", "2026-12-02#5", "2026-12-02#6"]);
  assert.deepEqual(slotsFor("2026-12-03"), ["2026-12-03", "2026-12-03#2"]);
  assert.equal(slotFor("2026-12-15"), "2026-12-15");
  assert.equal(slotFor("2026-12-16"), null);
  const per = grantUqor + settlementUqor + refillFee;
  assert.equal(reserveAfter("2026-12-01"), 32 * per);
  assert.equal(reserveAfter("2026-12-02"), 26 * per);
  assert.equal(reserveAfter("2026-12-15"), 0);
  assert.ok(grants.size * per <= scheduleBalanceUqor);
  assert.ok(allowance + fundingFee <= 6000000);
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
