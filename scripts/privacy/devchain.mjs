// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import { findings } from "./results.mjs";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { stack } from "../../packages/node/test/production/stack-fixture.mjs";
import { runUseCases } from "../../packages/node/src/usecases/scenarios.mjs";
import { events } from "../../packages/node/src/usecases/index.mjs";
import { openDelivery } from "../../packages/node/src/client.mjs";
import { useCases } from "../../packages/node/src/usecases/index.mjs";
import { scan as watch } from "../../packages/node/src/watchtower.mjs";
import { abi, clients, NETWORKS } from "../../packages/node/src/lib.mjs";
import { json, markers as m, read, ROOT, rpcCall, viem } from "./common.mjs";
import { scanner, scanPublicMaterial, scanTree } from "./scan.mjs";
import { auditChain, collect } from "./chain.mjs";
import { thresholdEvidence } from "./threshold.mjs";
import { custody, encryption, gatewayProbe } from "./probes.mjs";

const capture = fs.mkdtempSync(path.join(ROOT, "scripts/privacy/run-"));
process.env.FHISH_PRIVACY_CAPTURE = capture;
process.env.FHISH_ENABLE_DRILL = "1";
const cleanup = [],
  s = scanner(),
  report = {
    network: "fhish-devchain",
    startedAt: new Date().toISOString(),
    scenarios: {},
    canaryTransactions: {},
  };
const record = (name, data) => {
  report.scenarios[name] = data;
  console.log(name.split(":")[0]);
};
try {
  const f = await stack({ after: (fn) => cleanup.push(fn) }), { dep, pub, sdk: { alice: A, bob: B } } = f;
  const rpc = NETWORKS.local.rpc;
  report.custody = custody("local");
  report.encryption = await encryption("local", pub, dep, capture);
  report.gatewayTiming = await gatewayProbe(
    f.relayer,
    fs.readFileSync(path.join(ROOT, ".data/local/keys/tfhe/public_key.bin")),
    dep,
  );
  // Exercise the repository's own correctness drill before the long scenario stream.
  const ex = A.contract("FhishExecutor", dep.executor), set = A.contract("FhishSettlement", dep.settlement);
  const results = [];
  for (const v of [m.payment, m.quote]) {
    const input = await A.input(dep.roles.alice, v);
    const rc = await ex.write("verifyInput", [input.handle, dep.roles.alice, input.proof]);
    results.push(events(rc, "FhishExecutor", dep.executor, "FheOp")[0].result);
  }
  await f.settled();
  const seq = Number(await f.seq()) + 1;
  const armed = await fetch(f.relayer + "/drill/corrupt", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: json({ seq }),
  });
  assert.ok(armed.ok);
  await ex.write("max", results);
  await f.waitFor("posted drill result", async () => Number(await f.next()) > seq);
  const observer = { network: "local", deployment: dep, dataDir: f.dir, coprocessorUrl: f.relayer };
  const challenge = await watch({ ...observer, challenge: true, privateKey: f.keys.watcher });
  assert.deepEqual(challenge.mismatches.map((x) => x.seq), [seq]);
  await f.waitFor("committee ruling", async () => {
    const r = await set.read("challenges", [0n]);
    return r[6] && r[7];
  });
  await f.settled();
  const repair = await watch(observer);
  assert.deepEqual(repair.mismatches, []);
  record("Fraud challenge", { seq, challenge: challenge.challenges[0].tx, repaired: repair.ok });
  const oldClose = http.Server.prototype.close;
  let bridge;
  http.Server.prototype.close = function (...args) {
    if (!bridge) return oldClose.apply(this, args);
    const peer = bridge;
    bridge = null;
    const endpoint = "http://127.0.0.1:" + this.address().port, server = this;
    (async () => {
      assert.equal(Number(BigInt(await rpcCall(endpoint, "eth_chainId"))), 98001);
      const d = { chainId: 98001, deployedAt: 0, useCases: { BridgeEscrow: peer.escrow } },
        end = Number(BigInt(await rpcCall(endpoint, "eth_blockNumber")));
      report.bridgeSource = await auditChain({
        rpc: endpoint,
        dep: d,
        end,
        chainData: await collect(endpoint, d, end, true),
        s,
      });
    })().catch((e) => report.bridgeSource = { error: e.message }).finally(() => oldClose.apply(server, args));
    return this;
  };
  try {
    await runUseCases({
      ...f,
      checks: { losingBid: m.bid },
      step: (name, data) => {
        if (name.startsWith("Bridge and")) bridge = data;
        if (name === "Use case deployments") {
          dep.useCases = Object.fromEntries(Object.entries(data).map(([n, d]) => [n, d.address]));
        }
        record(name, data);
      },
    });
  } finally {
    http.Server.prototype.close = oldClose;
  }
  const u = dep.useCases, alice = dep.roles.alice, bob = dep.roles.bob;
  const write = async (label, fn) => {
    const rc = await fn;
    report.canaryTransactions[label] = rc.transactionHash;
    return rc;
  };
  const base = A.contract("ConfidentialQOR", dep.token);
  await write("public wrap", base.write("wrap", [], 20n * 10n ** 12n));
  const funded = await A.input(dep.token, 7n);
  await write("funded transfer", base.write("confidentialTransfer", [bob, funded.handle, funded.proof]));
  await write("legacy unwrap", B.contract("ConfidentialQOR", dep.token).write("unwrap", [2n]));
  const pay = await A.input(dep.token, m.payment);
  await write(
    "payment",
    A.contract("ConfidentialQOR", dep.token).write("confidentialTransfer", [bob, pay.handle, pay.proof]),
  );
  const lim = await A.input(dep.mandate, m.limit);
  await write(
    "legacy mandate",
    A.contract("SpendMandate", dep.mandate).write("setLimit", [lim.handle, lim.proof]),
  );
  const md = A.contract("SpendMandate", dep.mandate);
  await write("mandate funding", md.write("fund", [], 10n * 10n ** 12n));
  const agent = useCases({
    ...clients("local", f.keys.agent),
    network: "local",
    dep,
    relayer: f.relayer,
    pub,
    gas: 8000000n,
  });
  const exceeded = await agent.input(dep.mandate, m.limit + 1n);
  await write(
    "mandate over limit",
    agent.contract("SpendMandate", dep.mandate).write("pay", [bob, exceeded.handle, exceeded.proof]),
  );
  const feats = await Promise.all([m.feature, 0n, 1n].map((n) => A.input(dep.score, n)));
  await write(
    "score",
    A.contract("EncryptedScore", dep.score).write("submit", [
      feats.map((x) => x.handle),
      feats.map((x) => x.proof),
    ]),
  );
  await write("token", A.token(u.Cash).send(bob, m.payment));
  await write("withdraw", B.token(u.Native).unwrap(m.withdraw));
  await write(
    "salary",
    A.payroll(u.PrivatePayroll).pay(viem.keccak256(viem.toHex("audit payroll")), [{
      employee: bob,
      salary: m.salary,
    }]),
  );
  await write("quote", A.otc(u.ConfidentialOTC).offer(bob, m.quote, m.payment));
  await write("loan", B.lending(u.PrivateLending).borrow(m.debt));
  await write("band", B.score(u.SalaryBandScore).band(m.feature));
  await write("allocation", A.airdrop(u.PrivateAirdrop).allocate(alice, m.allocation));
  await write("limit", A.mandate(u.MultiLimitMandate).configure(m.limit, m.payment));
  await f.settled();
  const handle = await A.contract("SpendMandate", dep.mandate).read("remaining");
  await assert.rejects(
    pub.simulateContract({
      address: dep.oracle,
      abi: abi("FhishDecryptionOracle"),
      functionName: "requestUserDecryption",
      args: [handle],
      account: dep.roles.agent,
    }),
    (e) => e.cause?.data?.errorName === "NotAllowed" || /NotAllowed/.test(e.message),
  );
  const opened = await A.decrypt(handle);
  assert.equal(opened.value, m.limit);
  const receipt = await pub.getTransactionReceipt({ hash: opened.tx });
  const opts = {
    network: "local",
    pub,
    wallet: f.users.alice.wallet,
    dep,
    handle,
    receipt,
    nodeUrls: f.nodeUrls,
    committeeKeyHashes: f.committeeKeyHashes,
  };
  await assert.rejects(openDelivery({ ...opts, sealKeys: f.users.bob.sealKeys }), /only 0 node/);
  const req = events(receipt, "FhishDecryptionOracle", dep.oracle, "UserDecryptionRequested")[0];
  const evidence = await thresholdEvidence({
    network: "local",
    pub,
    dep,
    nodeUrls: f.nodeUrls,
    id: req.id,
    handle,
    user: alice,
    sealKeys: f.users.alice.sealKeys,
    expected: m.limit,
    committeeKeyHashes: f.committeeKeyHashes,
  });
  report.sealedRead = {
    request: String(req.id),
    handle,
    verifiedNodes: opened.nodes,
    authorizedMatch: true,
    unauthorizedRequestRefused: true,
    wrongRecipientRefused: true,
    ...evidence,
  };
  const oracle = A.contract("FhishDecryptionOracle", dep.oracle);
  const publicCount = await oracle.read("requestCount");
  await f.waitFor("all public openings settled", async () => {
    for (let id = 0n; id < publicCount; id++) if (!(await oracle.read("requests", [id]))[4]) return false;
    return true;
  });
  report.devStats = await pub.request({ method: "qore_devStats" });
  for (const role of f.roles) await f.crash(role);
  report.httpAndLogs = Object.fromEntries(
    f.roles.map((role) => [role, read(path.join(capture, role + ".json"))]),
  );
  const end = Number(await pub.getBlockNumber());
  report.chain = await auditChain({
    rpc,
    dep,
    end,
    chainData: await collect(rpc, dep, end, true),
    s,
    ctDir: path.join(f.dir, "coprocessor/ct"),
  });
  scanTree(s, f.dir, "runtime disk", (f) => f === "keys");
  scanPublicMaterial(s, path.join(ROOT, ".data/local/keys"));
  report.scan = s.result();
  Object.assign(report, findings(report));
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(
    path.join(ROOT, "docs/proof/privacy-audit-devchain.json"),
    JSON.stringify(JSON.parse(json(report)), null, 2) + "\n",
  );
} finally {
  for (const fn of cleanup.reverse()) await fn();
  fs.rmSync(capture, { recursive: true, force: true });
}
