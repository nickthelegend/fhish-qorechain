// MIT · Copyright (c) 2026 Nivesh Gajengi
// Shared state for the sponsored auction and trading demos. Signers are created on the VPS and never leave it.
import fs from "node:fs";
import { db } from "./pool.mjs";

export const appConfig = JSON.parse(fs.readFileSync(new URL("./apps-config.json", import.meta.url)));
db.exec(`CREATE TABLE IF NOT EXISTS app_wallets(role TEXT PRIMARY KEY, signer TEXT NOT NULL, pq BLOB NOT NULL,
    seal BLOB NOT NULL, address TEXT UNIQUE NOT NULL);
  CREATE TABLE IF NOT EXISTS app_rounds(id INTEGER PRIMARY KEY, end_block INTEGER NOT NULL, state TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS app_visitors(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, lease TEXT UNIQUE NOT NULL,
    ip TEXT NOT NULL, issued INTEGER NOT NULL, kem TEXT NOT NULL, xkey TEXT NOT NULL, signer TEXT, pq BLOB,
    address TEXT, round INTEGER, state TEXT NOT NULL, request TEXT, data TEXT NOT NULL DEFAULT '{}', failures INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS app_txs(key TEXT PRIMARY KEY, address TEXT NOT NULL, raw TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS app_health(id INTEGER PRIMARY KEY CHECK(id=1), report TEXT NOT NULL);`);

export const kinds = { auction: "Auction", trade: "Trade" };
const hour = 3600000;

export function appHealth(now = Date.now()) {
  const row = db.prepare("SELECT report FROM app_health WHERE id=1").get();
  if (!row) return { state: "setup_required" };
  const report = JSON.parse(row.report);
  if (now - Date.parse(report.checkedAt) > 5 * 60000) report.state = "stale";
  return report;
}

// One immediate transaction enforces the per-address, per-day and budget limits before a signer is created.
export function reserveVisitor(kind, lease, ip, keys) {
  if (!/^0x[0-9a-f]{3136}$/.test(keys.kem) || !/^0x[0-9a-f]{64}$/.test(keys.xkey)) throw status(400, "Invalid recipient public key.");
  const health = appHealth();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db.prepare("SELECT * FROM app_visitors WHERE lease=?").get(lease);
    if (existing) {
      if (existing.kind !== kind || existing.kem !== keys.kem || existing.xkey !== keys.xkey) throw status(409, "Session already bound to another recipient.");
    } else {
      const now = Date.now(), dayStart = Date.parse(new Date(now).toISOString().slice(0, 10) + "T00:00:00Z");
      if (health.state !== "ok") throw status(503, "Setup required · The " + kinds[kind].toLowerCase() + " demo service is not ready (" + health.state + ").");
      const reserve = kind === "auction" ? appConfig.auctionReserveUqor : appConfig.tradeReserveUqor;
      if (BigInt(health.houseUqor ?? 0) < BigInt(reserve)) throw status(503, "Setup required · The sponsored " + kinds[kind].toLowerCase() + " budget is used up.");
      const perIp = appConfig.hourlyPerIp ?? 3;
      if (db.prepare("SELECT count(*) AS n FROM app_visitors WHERE ip=? AND issued>?").get(ip, now - hour).n >= perIp)
        throw status(429, perIp + " app sessions have started from this IP in the last hour. Try again later.");
      const cap = kind === "auction" ? appConfig.dailyAuctions : appConfig.dailyTrades;
      if (db.prepare("SELECT count(*) AS n FROM app_visitors WHERE kind=? AND issued>=?").get(kind, dayStart).n >= cap)
        throw status(429, "Today's sponsored " + kinds[kind].toLowerCase() + " sessions have been claimed. The UTC daily limit is " + cap + ".");
      if (db.prepare("SELECT count(*) AS n FROM app_visitors WHERE state NOT IN ('done','failed','expired')").get().n >= 2)
        throw status(429, "Two sponsored app sessions are already running. Try again in a few minutes.");
      db.prepare("INSERT INTO app_visitors(kind,lease,ip,issued,kem,xkey,state) VALUES(?,?,?,?,?,?,'queued')").run(kind, lease, ip, now, keys.kem, keys.xkey);
    }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}

export function visitorByLease(lease) {
  return db.prepare("SELECT * FROM app_visitors WHERE lease=?").get(lease);
}

// The browser receives only public chain data, never the signer.
export function publicView(row) {
  const data = JSON.parse(row.data);
  const round = row.round ? db.prepare("SELECT * FROM app_rounds WHERE id=?").get(row.round) : null;
  const roundData = round ? JSON.parse(round.data) : null;
  return {
    kind: row.kind, state: row.state, address: row.address ?? null, issued: new Date(row.issued).toISOString(),
    error: data.error ?? null, steps: data.steps ?? {}, txs: data.txs ?? {}, reads: data.reads ?? [], result: data.result ?? null,
    round: round && { id: round.id, endBlock: round.end_block, state: round.state, auction: roundData.auction ?? null,
      deposit: appConfig.deposit, lotUnits: appConfig.lotUnits, seller: roundData.seller ?? null, txs: roundData.txs ?? {},
      demoBidders: roundData.demoBidders ?? [], winner: roundData.winner ?? null, reveal: roundData.reveal ?? null },
    trade: row.kind === "trade" ? { otc: appConfig.otc, base: appConfig.native, quote: appConfig.cash, takerCap: appConfig.takerCap,
      taker: data.taker ?? null, order: data.order ?? null, takerOpening: data.takerOpening ?? null } : null,
    chainId: 9800,
  };
}

export function queueRequest(row, kind, expected, request) {
  if (row.kind !== kind) throw status(409, "This session belongs to the " + kinds[row.kind] + " demo.");
  if (row.state !== expected) throw status(409, row.request ? "Your encrypted input is already queued." : "The session is not ready for this step.");
  const updated = db.prepare("UPDATE app_visitors SET request=?, state=? WHERE id=? AND state=?").run(JSON.stringify(request), "input_queued", row.id, expected);
  if (!updated.changes) throw status(409, "The session changed. Refresh its state.");
}

function status(code, message) { return Object.assign(new Error(message), { status: code }); }
