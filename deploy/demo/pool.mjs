// Offline operations. The VPS creates its own disposable signers. Only public addresses leave it.
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { identity, maxDailyLeases } from "./chain.mjs";
export const db = new DatabaseSync(process.env.FHISH_DEMO_DB ?? "/state/demo.sqlite");
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS accounts(day TEXT, slot INTEGER, signer TEXT NOT NULL, pq BLOB NOT NULL,
    address TEXT UNIQUE NOT NULL, ready INTEGER DEFAULT 0, lease TEXT UNIQUE, ip TEXT, issued INTEGER,
    kem TEXT, xkey TEXT, PRIMARY KEY(day,slot));
  CREATE TABLE IF NOT EXISTS transactions(address TEXT, action TEXT, raw TEXT NOT NULL, hash TEXT NOT NULL,
    PRIMARY KEY(address,action));
  CREATE TABLE IF NOT EXISTS refill_health(id INTEGER PRIMARY KEY CHECK(id=1), report TEXT NOT NULL);`);
db.exec("BEGIN IMMEDIATE");
try {
  if (!db.prepare("PRAGMA table_info(accounts)").all().some(c=>c.name==="swept")) {
    db.exec("ALTER TABLE accounts ADD COLUMN swept INTEGER NOT NULL DEFAULT 0");
  }
  db.exec("COMMIT");
} catch (e) { db.exec("ROLLBACK"); throw e; }
export const today = () => new Date().toISOString().slice(0,10);
const perIpPerHour = 3;
export function paySessionUsage(now = Date.now()) {
  const utcDay = new Date(now).toISOString().slice(0, 10);
  const start = Date.parse(utcDay + "T00:00:00Z");
  const { n } = db.prepare("SELECT count(*) AS n FROM accounts WHERE issued>=? AND issued<?").get(start, start + 86400000);
  return { utcDay, issuedToday: n, dailyCap: maxDailyLeases, perIpPerHour };
}

// The reservation transaction calls this only for a new Pay lease.
export function payQuotaError(ip, now) {
  const recent = db.prepare("SELECT count(*) AS n FROM accounts WHERE ip=? AND issued>?").get(ip, now - 3600000);
  if (recent.n >= perIpPerHour) return "Three sessions have started from this IP in the last hour. Try again later.";
  const { issuedToday, dailyCap } = paySessionUsage(now);
  if (issuedToday >= dailyCap) return "Today's sponsored sessions have been claimed. The UTC daily limit is " + dailyCap + ".";
  return null;
}

// Slot -1 is reserved for the daily VPS grant. Older launch accounts use slots >= 0.
export function refillAccount(day) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const lookup = db.prepare("SELECT * FROM accounts WHERE day=? AND slot=-1");
    let row = lookup.get(day);
    if (!row) {
      const signer = "0x" + randomBytes(32).toString("hex"), pq = randomBytes(32);
      const address = identity(signer, pq).account.address;
      db.prepare("INSERT INTO accounts(day,slot,signer,pq,address) VALUES(?,-1,?,?,?)").run(day, signer, pq, address);
      row = lookup.get(day);
    }
    db.exec("COMMIT");
    return row;
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}

export function refillHealth(now = Date.now()) {
  const row = db.prepare("SELECT report FROM refill_health WHERE id=1").get();
  if (!row) return { state: "setup_required" };
  const report = JSON.parse(row.report);
  if (now - Date.parse(report.checkedAt) > 30 * 60000) report.state = "stale";
  return report;
}
export function manifest() {
  const d = JSON.parse(fs.readFileSync("/config/diana.json"));
  if (d.chainId !== 9800 || d.network !== "diana") throw Error("Expected the Diana deployment");
  return d;
}
