// Offline operations. The VPS creates its own disposable signers. Only public addresses leave it.
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { identity, slots } from "./chain.mjs";
export const db = new DatabaseSync(process.env.FHISH_DEMO_DB ?? "/state/demo.sqlite");
db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS accounts(day TEXT, slot INTEGER, signer TEXT NOT NULL, pq BLOB NOT NULL,
    address TEXT UNIQUE NOT NULL, ready INTEGER DEFAULT 0, lease TEXT UNIQUE, ip TEXT, issued INTEGER,
    kem TEXT, xkey TEXT, PRIMARY KEY(day,slot));
  CREATE TABLE IF NOT EXISTS transactions(address TEXT, action TEXT, raw TEXT NOT NULL, hash TEXT NOT NULL,
    PRIMARY KEY(address,action));`);
if (!db.prepare("PRAGMA table_info(accounts)").all().some(c=>c.name==="swept")) {
  db.exec("ALTER TABLE accounts ADD COLUMN swept INTEGER NOT NULL DEFAULT 0");
}
export const today = () => new Date().toISOString().slice(0,10);
export function inventory() {
  const day = today();
  db.exec("BEGIN IMMEDIATE");
  try {
    const insert = db.prepare("INSERT INTO accounts(day,slot,signer,pq,address) VALUES(?,?,?,?,?)");
    for (let i = 0; i < slots; i++) {
      if (db.prepare("SELECT 1 FROM accounts WHERE day=? AND slot=?").get(day,i)) continue;
      const signer = "0x" + randomBytes(32).toString("hex"), pq = randomBytes(32);
      insert.run(day, i, signer, pq, identity(signer,pq).account.address);
    }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return db.prepare("SELECT address FROM accounts WHERE day=? AND slot<? ORDER BY slot").all(day,slots).map(r=>r.address);
}
export function manifest() {
  const d = JSON.parse(fs.readFileSync("/config/diana.json"));
  if (d.chainId !== 9800 || d.network !== "diana") throw Error("Expected the Diana deployment");
  return d;
}
