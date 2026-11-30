// MIT · Copyright (c) 2026 Nivesh Gajengi
import { fork } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { toHex } from "viem";
import { mldsa87 } from "@qorechain/pqc";
import { generateSealKeys } from "@qorechain/qoreseal";
import { startDevchain } from "../../../devchain/src/server.mjs";
import { ROOT, NETWORKS, abi, clients } from "../../src/lib.mjs";
import { deploy, accountKeys } from "../../src/deploy.mjs";
import { registerSealKey } from "../../src/client.mjs";
import { useCases } from "../../src/usecases/index.mjs";
import { scratch } from "./engine-fixture.mjs";

export async function waitFor(what, fn, ms = 180_000) {
  const deadline = performance.now() + ms;
  do {
    const result = await fn();
    if (result) return result;
    await delay(150);
  } while (performance.now() < deadline);
  throw new Error("timed out waiting for " + what);
}

export async function stack(t, { nodes = true } = {}) {
  const dir = scratch("production-chain-");
  const children = new Map();
  const reservations = [];
  const oldRpc = NETWORKS.local.rpc;
  let chain, onBlock;
  async function crash(role) {
    const p = children.get(role);
    if (!p) return;
    const exit = p.exitCode === null && p.signalCode === null ? once(p, "exit") : Promise.resolve();
    try { process.kill(-p.pid, "SIGKILL"); } catch (e) { if (e.code !== "ESRCH") throw e; }
    await exit;
    children.delete(role);
  }
  t.after(async () => {
    await Promise.all([...children.keys()].map(crash));
    for (const r of reservations) if (r.listening) await new Promise(resolve => r.close(resolve));
    await chain?.close();
    NETWORKS.local.rpc = oldRpc;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const keyDir = path.join(ROOT, ".data/local/keys");
  fs.symlinkSync(keyDir, path.join(dir, "keys"));
  chain = await startDevchain({ port: 0, log: () => onBlock?.() });
  const rpc = "http://127.0.0.1:" + chain.server.address().port;
  NETWORKS.local.rpc = rpc;
  const dep = await deploy("local", { writeManifest: false });
  const keys = accountKeys("local");
  const { pub } = clients("local");
  const roles = ["coprocessor", ...(nodes ? ["node0", "node1", "node2"] : [])];
  const ports = {};
  for (const role of roles) {
    const server = net.createServer();
    reservations.push(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    ports[role] = server.address().port;
  }
  const url = role => "http://127.0.0.1:" + ports[role];
  const relayer = url("coprocessor");
  const nodeUrls = roles.slice(1).map(url);
  async function start(role, { corruptSeq = null } = {}) {
    const slot = reservations[roles.indexOf(role)];
    if (slot.listening) await new Promise(resolve => slot.close(resolve));
    const p = fork(new URL("./service-worker.mjs", import.meta.url), [], {
      detached: true, stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: { ...process.env, FHISH_RPC: rpc, FHISH_HOST: "127.0.0.1" },
    });
    children.set(role, p);
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(role + " timed out during startup")), 90_000);
      const earlyExit = code => {
        clearTimeout(timer);
        reject(new Error(role + " exited during startup (" + code + ")"));
      };
      p.once("exit", earlyExit);
      p.once("message", msg => {
        clearTimeout(timer);
        p.off("exit", earlyExit);
        msg === "ready" ? resolve() : reject(new Error("unexpected startup message"));
      });
    });
    const index = roles.indexOf(role) - 1;
    p.send({ role, corruptSeq, deployment: dep, network: "local", dataDir: dir, port: ports[role], index,
      peers: nodeUrls.filter((_, i) => i !== index), coprocessorUrl: relayer, batchEveryMs: 0, pollMs: 900 });
    await ready;
  }
  const read = (address, name, fn, args = []) => pub.readContract({ address, abi: abi(name), functionName: fn, args });
  const seq = () => read(dep.executor, "FhishExecutor", "seq");
  const next = () => read(dep.settlement, "FhishSettlement", "nextSeq");
  const mine = (n = 6) => pub.request({ method: "qore_devMine", params: [toHex(n)] });
  const settled = async () => {
    const last = await seq();
    await waitFor("batch covering operation " + last, async () => await next() > last);
    await mine(Number(dep.params.challengeWindow));
  };
  const committeeKeyHashes = JSON.parse(fs.readFileSync(path.join(keyDir, "public.json"))).nodes.map(n => n.mldsaKeyHash);
  const users = {}, sdk = {};
  for (const role of ["alice", "bob"]) {
    const user = { ...clients("local", keys[role]), sealKeys: generateSealKeys(), mldsa: mldsa87.keygen() };
    const msg = new TextEncoder().encode("qorechain-pqc-register|98000|" + user.account.address.toLowerCase());
    await pub.request({ method: "qore_devRegisterPqcKey", params: [user.account.address, toHex(user.mldsa.publicKey), toHex(mldsa87.sign(user.mldsa.secretKey, msg))] });
    await registerSealKey({ ...user, pub, dep });
    users[role] = user;
    sdk[role] = useCases({ ...user, dep, pub, network: "local", nodeUrls, committeeKeyHashes, relayer, gas: 24_000_000n });
  }
  if (nodes) for (const role of roles) await start(role);
  function crashAtNextReceipt(role) {
    // sendRaw has committed the transaction, but its response has not yet left the RPC server.
    const p = children.get(role);
    const exit = once(p, "exit");
    onBlock = () => {
      onBlock = null;
      process.kill(-p.pid, "SIGKILL");
    };
    return exit.then(() => children.delete(role));
  }
  return { crashAtNextReceipt, dir, dep, keys, pub, roles, users, sdk, seq, next, mine, settled, read, start, crash, relayer, nodeUrls, committeeKeyHashes, network: "local", waitFor };
}
