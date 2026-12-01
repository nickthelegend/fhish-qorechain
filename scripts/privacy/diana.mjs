// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import { journalDisclosures } from "./journals.mjs";
import { findings } from "./results.mjs";
import path from "node:path";
import assert from "node:assert/strict";
import { abi, clients, NETWORKS } from "../../packages/node/src/lib.mjs";
import { dockerEvaluator } from "./docker.mjs";
import { auditChain, collect } from "./chain.mjs";
import { archivedCalls } from "./archived.mjs";
import { replay } from "./replay.mjs";
import { scanFile, scanner, scanPublicMaterial, scanTree } from "./scan.mjs";
import { custody, encryption } from "./probes.mjs";
import { batch, quantity, read, ROOT, rpcCall, viem, writeReport } from "./common.mjs";

const dep = read(path.join(ROOT, "deployments/diana-original.json"));
const prior = read(path.join(ROOT, "docs/proof/diana-e2e.json"));
const end = prior.finalChainState.block, rpc = NETWORKS.diana.rpc, s = scanner();
const local = path.join(ROOT, ".data/diana"), tmp = fs.mkdtempSync(path.join(ROOT, "scripts/privacy/run-"));
const result = {
  network: "qorechain-diana",
  rpc,
  startedAt: new Date().toISOString(),
  executor: dep.executor,
};
try {
  assert.equal(Number(BigInt(await rpcCall(rpc, "eth_chainId"))), dep.chainId);
  const data = await collect(rpc, dep, end);
  const instances = Object.values(dep.txs).filter((t) => t.runtimeCodeHash);
  const codes = await batch(rpc, instances.map((t) => ["eth_getCode", [t.address, quantity(end)]]));
  for (const [i, t] of instances.entries()) assert.equal(viem.keccak256(codes[i]), t.runtimeCodeHash);
  result.verifiedRuntimeCodeHashes = instances.length;
  result.priorScenarios = prior.steps.map((x) => x.step);
  // Confirm the prior scenario ledger actually belongs to the block/receipt corpus.
  const ids = new Set(data.txs.map((t) => t.hash));
  for (const t of prior.evmTransactions) assert.ok(ids.has(t.hash), t.hash);
  result.reconciledPriorTransactions = prior.evmTransactions.length;
  console.log("Reconciled Diana block and receipt corpus");
  result.archiveReplay = await archivedCalls(rpc, dep, data);
  const { pub } = clients("diana");
  result.custody = custody("diana");
  assert.equal(result.custody.keySetId, dep.keySetId);
  try {
    result.docker = await dockerEvaluator();
  } catch (e) {
    // Other probes remain usable if the local daemon or prebuilt image is unavailable.
    result.docker = {
      status: "BLOCKED",
      reason: String(e.stderr ?? e.message).split("\n").find(Boolean)?.slice(0, 240),
    };
  }
  console.log("Checked archive calls and evaluator availability");
  result.encryption = await encryption("diana", pub, dep, tmp);
  result.fresh = await replay({ dep, end, data, dir: tmp, s, rpc });
  console.log("Measured fresh encrypted inputs and threshold delivery");
  result.chain = await auditChain({
    rpc,
    dep,
    end,
    chainData: data,
    s,
    ctDir: path.join(local, "coprocessor/ct"),
  });
  result.bridgePeers = {};
  for (const name of ["BridgeEscrow", "BridgedQOR"]) {
    result.bridgePeers[name] = await pub.readContract({
      address: dep.useCases[name],
      abi: abi(name),
      functionName: "peer",
    });
  }
  for (const name of ["coprocessor", "node0", "node1", "node2", "watchtower"]) {
    scanTree(s, path.join(local, name), "retained " + name + " disk");
  }
  scanTree(s, path.join(local, "ops"), "operator files", (f) => f === "node_modules");
  const disclosures = journalDisclosures(dep, data);
  result.clientPlaintextFiles = disclosures.filter((r) => r.visibility === "operator");
  result.publishedTestOpenings = disclosures.filter((r) => r.visibility === "published test evidence");
  for (const filename of ["service.log", "final-service.log"]) {
    const log = path.join(ROOT, ".data/release-checks", filename);
    if (fs.existsSync(log)) scanFile(s, log, "active operator service log", filename);
  }
  const logFile = path.join(local, "ops/services.log");
  result.retainedServiceLog = {
    bytes: fs.statSync(logFile).size,
    publicOpeningLogLines: fs.readFileSync(logFile, "utf8").split("\n").filter((l) =>
      l.includes('"plaintext":')
    ).length,
  };
  scanPublicMaterial(s, path.join(local, "keys"));
  result.scan = s.result();

  result.unavailable = [
    ...(result.fresh.serviceDiskAndLogCapture === false ? ["Hosted replay service disk and stdout"] : []),
    "Original historical HTTP capture",
    "Remote validator disk, process memory, WAL and stdout",
    "Bound live bridge peer",
  ];
  Object.assign(result, findings(result));
  result.finishedAt = new Date().toISOString();
  writeReport(path.join(ROOT, "docs/proof/privacy-audit-diana.json"), result);
  console.log("Wrote Diana report");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
