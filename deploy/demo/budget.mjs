// MIT · Copyright (c) 2026 Nivesh Gajengi
// Diana amounts are in micro-QOR.
export const firstDay = "2026-12-02", lastDay = "2026-12-15";
export const targetReady = 3, dailyCap = 12, reserveUqor = 2000000;
export const grantUqor = 315000, settlementUqor = 0, refillFee = 40000;
export const registrationFee = 100000, fundingFee = 75000;
export const allowance = 6000000 - fundingFee;
export const maxRefillCost = grantUqor + settlementUqor + refillFee;

export function canSpend(balanceUqor, costUqor) {
  return BigInt(balanceUqor) >= BigInt(reserveUqor + costUqor);
}

export function initGrants(ledger) {
  ledger.exec("BEGIN IMMEDIATE");
  try {
    ledger.exec(`CREATE TABLE IF NOT EXISTS grants(slot TEXT PRIMARY KEY, day TEXT NOT NULL UNIQUE,
      address TEXT, amount INTEGER, tx TEXT, prepared INTEGER DEFAULT 0, completedUtc TEXT)`);
    if (!ledger.prepare("PRAGMA table_info(grants)").all().some(c => c.name === "completedUtc")) {
      ledger.exec("ALTER TABLE grants ADD COLUMN completedUtc TEXT");
    }
    ledger.exec("COMMIT");
  } catch (e) {
    ledger.exec("ROLLBACK");
    throw e;
  }
}

// Legacy day keys are YYYY-MM-DD, YYYY-MM-DD#2, etc. A reservation that
// finishes after midnight also uses one place in its completion day's budget.
export function usedToday(ledger, day, exceptSlot = "") {
  return ledger.prepare(`SELECT count(*) AS n FROM grants
    WHERE (substr(day,1,10)=? OR completedUtc=?) AND slot!=?`).get(day, day, exceptSlot).n;
}

// Called under the worker's exclusive lock. Reserve just one shortfall at a
// time so a retry, a lease or midnight cannot invalidate a whole batch.
export function nextRefill(ledger, day, ready, balanceUqor) {
  const pending = ledger.prepare(`SELECT g.*, j.id IS NOT NULL AS signed FROM grants g
    LEFT JOIN native_tx j ON j.id='Fhish demo refill ' || g.slot
    WHERE g.prepared=0 ORDER BY (g.tx IS NOT NULL OR j.id IS NOT NULL) DESC, g.rowid LIMIT 1`).get();
  // A transfer may already be mined, even if the process lost its response.
  // Reconcile first. Any actual broadcast still passes the live spending guard.
  if (pending?.tx || pending?.signed) return { state: "refilling", grant: pending };
  if (!pending && (day < firstDay || day > lastDay)) return { state: "finished" };
  if (!canSpend(balanceUqor, maxRefillCost)) return { state: "low_reserve" };
  if (ready >= targetReady) return { state: "ok" };
  if (usedToday(ledger, day, pending?.slot) >= dailyCap) return { state: "daily_cap" };
  if (pending) return { state: "refilling", grant: pending };

  const n = ledger.prepare("SELECT count(*) + 1 AS n FROM grants WHERE substr(day,1,10)=?").get(day).n;
  const slot = n === 1 ? day : day + "#" + n;
  const grant = ledger.prepare("INSERT INTO grants(slot,day) VALUES(?,?) RETURNING *").get(slot, slot);
  return { state: "refilling", grant };
}
