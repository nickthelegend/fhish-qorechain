// MIT · Copyright (c) 2026 Nivesh Gajengi
import test from "node:test";
import assert from "node:assert/strict";

test("Pay permits 12 leases per UTC day and three per IP in a rolling hour", async t => {
  process.env.FHISH_DEMO_DB = ":memory:";
  const { db, payQuotaError, paySessionUsage } = await import("./pool.mjs");
  t.after(() => db.close());
  const now = Date.parse("2026-12-02T23:59:59Z"), midnight = now + 1000;
  const insert = db.prepare(`INSERT INTO accounts(day,slot,address,signer,pq,ip,lease,issued)
    VALUES ('2026-12-02', ?, ?, '', X'', ?, ?, ?)`);
  for (let n = 0; n < 12; n++) {
    const ip = "client-" + Math.floor(n / 3);
    assert.equal(payQuotaError(ip, now), null);
    insert.run(n, "account-" + n, ip, "lease-" + n, now);
    if (n === 2) assert.match(payQuotaError(ip, now), /this IP/);
  }
  assert.deepEqual(paySessionUsage(now), { utcDay: "2026-12-02", issuedToday: 12, dailyCap: 12, perIpPerHour: 3 });
  assert.match(payQuotaError("new-client", now), /UTC daily limit is 12/);
  assert.equal(paySessionUsage(midnight).issuedToday, 0);
  assert.equal(payQuotaError("new-client", midnight), null);
  assert.match(payQuotaError("client-0", midnight), /this IP/);
  assert.equal(payQuotaError("client-0", now + 3600000), null);
});
