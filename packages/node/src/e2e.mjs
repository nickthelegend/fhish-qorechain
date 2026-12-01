// Fhish end to end on one machine: devchain + coprocessor + three decryption nodes + watchtower, real tfhe-rs,
// real ML-DSA-87 (pqcVerify), real ML-KEM-1024 (QoreSeal). Writes docs/proof/local-e2e.json.
//
//   node packages/node/src/e2e.mjs
//
// Scenario: register seal keys, wrap, encrypted transfer, an over-balance transfer that moves nothing, user
// decryption of both balances, an unwrap settled by 2-of-3 signatures, then the fraud drill: the coprocessor posts a
// wrong digest, the watchtower challenges, the committee rules fraud (FHE eq threshold-decrypted to one bit), the
// batches are invalidated, the bond is paid out, and honest results are re-posted.
import fs from "node:fs";
import path from "node:path";
import { parseEther, toHex, decodeEventLog, keccak256 } from "viem";
import { mldsa87 } from "@qorechain/pqc";
import { generateSealKeys } from "@qorechain/qoreseal";
import { runUseCases } from "./usecases/scenarios.mjs";
import { startDevchain } from "../../devchain/src/server.mjs";
import { ROOT, abi, clients, chainIndex, loadDeployment, log } from "./lib.mjs";
import { setup } from "./setup.mjs";
import { deploy, accountKeys } from "./deploy.mjs";
import { startCoprocessor } from "./coprocessor.mjs";
import { startNode } from "./kms-node.mjs";
import { scan } from "./watchtower.mjs";
import { inputEncryptor, submitInput, registerSealKey, userDecrypt } from "./client.mjs";
import * as wasm from "node-tfhe";
import { execFileSync } from "node:child_process";

/** Run the watchtower from the pinned relayer image (same engine build as the coprocessor). */
function dockerScan({ challenge, watcherKey }) {
  const args = ["compose", "-p", process.env.FHISH_DOCKER_PROJECT ?? "fhish-qore", "--profile", "watch", "run", "--rm", "-e", "FHISH_WATCHER_KEY", "watchtower",
    "node", "packages/node/bin/fhish-watch.mjs", "scan", "--network", "local", "--coprocessor", "http://coprocessor:8701", ...(challenge ? ["--challenge"] : [])];
  let out;
  try {
    out = execFileSync("docker", args, { cwd: ROOT, encoding: "utf8", env: { ...process.env, FHISH_WATCHER_KEY: watcherKey ?? "" }, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
  } catch (e) {
    out = e.stdout; // exit 3 = mismatches found
  }
  const lines = out.split("\n");
  return JSON.parse(lines.slice(lines.indexOf("{")).join("\n"));
}

// FHISH_E2E_EXTERNAL=1: the devchain and the relayer (coprocessor + 3 nodes) already run, e.g. in Docker.
const EXTERNAL = process.env.FHISH_E2E_EXTERNAL === "1";
const RELAYER = process.env.FHISH_COPROCESSOR ?? "http://127.0.0.1:8701";

const network = "local";
const T0 = Date.now();
const proof = { what: EXTERNAL ? "Fhish end-to-end run against the Docker relayer" : "Fhish local end-to-end run", mode: EXTERNAL ? "docker" : "in-process", startedAt: new Date().toISOString(), steps: [] };
const step = (name, data = {}) => {
  const s = { step: name, sec: +((Date.now() - T0) / 1000).toFixed(1), ...data };
  proof.steps.push(s);
  log("e2e", name, data);
};
const settlementWaitMs = Number(process.env.FHISH_E2E_SETTLEMENT_TIMEOUT_MS ?? 120_000);
if (!Number.isSafeInteger(settlementWaitMs) || settlementWaitMs <= 0) {
  throw new Error("FHISH_E2E_SETTLEMENT_TIMEOUT_MS must be a positive integer");
}
const waitFor = async (what, fn, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
};

const services = [];
let devchain;
try {
  let cop;
  let pubKeys;
  let dep;
  const keys = accountKeys(network);
  const nodeUrls = [0, 1, 2].map((i) => process.env[`FHISH_NODE${i}_URL`] ?? `http://127.0.0.1:${8710 + i}`);
  if (!EXTERNAL) {
    fs.rmSync(path.join(ROOT, ".data", network, "coprocessor"), { recursive: true, force: true });
    for (let i = 0; i < 3; i++) fs.rmSync(path.join(ROOT, ".data", network, `node${i}`), { recursive: true, force: true });
    fs.rmSync(path.join(ROOT, ".data", network, "watchtower"), { recursive: true, force: true });
    devchain = await startDevchain({ port: 8645 });
    step("devchain up", { chainId: devchain.chainId, rpc: "http://127.0.0.1:8645" });
    pubKeys = setup(network);
    step("keys ready", { keySetId: pubKeys.keySetId, lweDimension: pubKeys.tfhe.lwe_dimension, nodes: 3, threshold: 2 });
    dep = await deploy(network);
    step("contracts deployed", { executor: dep.executor, settlement: dep.settlement, oracle: dep.oracle, token: dep.token, gas: Object.fromEntries(Object.entries(dep.txs).filter(([, v]) => v.gasUsed).map(([k, v]) => [k, v.gasUsed])) });
    cop = await startCoprocessor({ network, privateKey: keys.coprocessor, batchEveryMs: 1500 });
    services.push(cop);
    for (let i = 0; i < 3; i++) {
      services.push(await startNode({ network, index: i, port: 8710 + i, privateKey: keys[`node${i}`], peers: nodeUrls.filter((_, j) => j !== i), coprocessorUrl: RELAYER, pollMs: 1000 }));
    }
    step("coprocessor and 3 decryption nodes up (in-process)");
  } else {
    pubKeys = JSON.parse(fs.readFileSync(path.join(ROOT, ".data", network, "keys", "public.json"), "utf8"));
    dep = loadDeployment(network);
    const st = await (await fetch(`${RELAYER}/status`)).json();
    const nodes = await Promise.all(nodeUrls.map(async (u) => (await fetch(`${u}/status`)).json()));
    step("relayer is up in Docker", { coprocessor: st.coprocessor, executor: st.executor, nodes: nodes.map((n) => ({ node: n.node, shares: n.shares })) });
    cop = {
      setCorruptSeq: async (seq) => {
        const r = await fetch(`${RELAYER}/drill/corrupt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seq }) });
        if (!r.ok) throw new Error(`the relayer refused the drill (${(await r.json()).error}); start it with FHISH_ENABLE_DRILL=1`);
      },
      get stats() { return null; },
    };
  }
  const encrypt = await inputEncryptor(wasm, RELAYER, dep);
  step("network input parameters fetched for client-side WASM encryption", {scheme: dep.inputProofScheme ?? "legacy"});

  const A = clients(network, keys.alice);
  const B = clients(network, keys.bob);
  const pub = A.pub;
  const tok = abi("ConfidentialQOR");
  const committeeKeyHashes = pubKeys.nodes.map((n) => n.mldsaKeyHash);
  const mine = (n = 6) => pub.request({ method: "qore_devMine", params: [toHex(n)] });
  const settled = async () => {
    // wait until every recorded op is in a batch, then pass the challenge window
    await waitFor("batch covering all ops", async () => {
      const seq = await pub.readContract({ address: dep.executor, abi: abi("FhishExecutor"), functionName: "seq" });
      const next = await pub.readContract({ address: dep.settlement, abi: abi("FhishSettlement"), functionName: "nextSeq" });
      return next > seq;
    }, settlementWaitMs);
    await mine(Number(dep.params.challengeWindow) + 1);
  };
  const send = async (who, fn, args, value) => {
    const hash = await who.wallet.writeContract({ address: dep.token, abi: tok, functionName: fn, args, value, gas: 6_000_000n });
    const rc = await pub.waitForTransactionReceipt({ hash });
    if (rc.status !== "success") throw new Error(`${fn} reverted (${hash})`);
    return rc;
  };

  // Users: an ML-DSA-87 key registered on the chain (devchain stand-in for MsgRegisterPQCKey) and a QoreSeal key.
  const users = {};
  for (const [name, c] of [["alice", A], ["bob", B]]) {
    const mldsa = mldsa87.keygen();
    const pop = mldsa87.sign(mldsa.secretKey, new TextEncoder().encode(`qorechain-pqc-register|98000|${c.account.address.toLowerCase()}`));
    await pub.request({ method: "qore_devRegisterPqcKey", params: [c.account.address, toHex(mldsa.publicKey), toHex(pop)] });
    const sealKeys = generateSealKeys();
    const rc = await registerSealKey({ pub, wallet: c.wallet, dep, sealKeys, mldsa });
    users[name] = { ...c, mldsa, sealKeys };
    step(`${name} registered a QoreSeal key bound to her ML-DSA-87 key`.replace("her", name === "bob" ? "his" : "her"), { tx: rc.transactionHash, gas: rc.gasUsed.toString() });
  }
  const balance = async (u) => {
    const h = await pub.readContract({ address: dep.token, abi: tok, functionName: "balanceOf", args: [u.account.address] });
    const r = await userDecrypt({ network, pub, wallet: u.wallet, dep, handle: h, sealKeys: u.sealKeys, nodeUrls, committeeKeyHashes });
    return { value: r.value, handle: h, nodes: r.nodes, tx: r.tx };
  };

  // 1. wrap
  let rc = await send(A, "wrap", [], parseEther("5"));
  step("alice wraps 5 QOR", { tx: rc.transactionHash, gas: rc.gasUsed.toString() });
  await settled();
  let a = await balance(users.alice);
  step("alice decrypts her balance (sealed to her ML-KEM key, 2 nodes)", { value: a.value.toString(), nodes: a.nodes });
  if (a.value !== 5_000_000n) throw new Error(`alice balance ${a.value}, want 5000000`);

  // 2. encrypted transfer of 1.5 QOR
  let t = Date.now();
  const list = await encrypt(5, 1_500_000n, A.account.address, dep.token);
  const encMs = Date.now() - t;
  const input = await submitInput(RELAYER, { ty: 5, list, user: A.account.address, app: dep.token });
  step("alice encrypts 1.5 QOR client-side (tfhe WASM, as in the browser) and gets an ML-DSA-87 input attestation", { ciphertextBytes: (list.length - 2) / 2, encryptMs: encMs, handle: input.handle, expandMs: input.expandMs });
  rc = await send(A, "confidentialTransfer", [B.account.address, input.handle, input.proof]);
  step("alice sends the encrypted amount to bob", { tx: rc.transactionHash, gas: rc.gasUsed.toString() });

  // 3. an over-balance transfer moves nothing
  const big = await submitInput(RELAYER, { ty: 5, list: await encrypt(5, 9_000_000n, A.account.address, dep.token), user: A.account.address, app: dep.token });
  rc = await send(A, "confidentialTransfer", [B.account.address, big.handle, big.proof]);
  step("alice tries to send 9 QOR she does not have", { tx: rc.transactionHash, gas: rc.gasUsed.toString() });
  await settled();
  a = await balance(users.alice);
  let b = await balance(users.bob);
  step("balances after both transfers (each decrypted by its owner only)", { alice: a.value.toString(), bob: b.value.toString() });
  if (a.value !== 3_500_000n || b.value !== 1_500_000n) throw new Error(`balances ${a.value}/${b.value}, want 3500000/1500000`);

  // 4. unwrap settled by a 2-of-3 threshold decryption
  const before = await pub.getBalance({ address: B.account.address });
  rc = await send(B, "unwrap", [1_000_000n]);
  const unwrapGas = rc.gasUsed * rc.effectiveGasPrice;
  const reqEv = rc.logs.map((l) => { try { return decodeEventLog({ abi: tok, ...l }); } catch { return null; } }).find((e) => e?.eventName === "UnwrapRequested");
  step("bob asks to unwrap 1 QOR", { tx: rc.transactionHash, request: reqEv.args.requestId.toString() });
  await settled();
  const or = abi("FhishDecryptionOracle");
  const receipt = await waitFor("oracle receipt", async () => {
    const r = await pub.readContract({ address: dep.oracle, abi: or, functionName: "receipts", args: [reqEv.args.requestId] });
    return r[6] > 0n ? r : null;
  });
  const after = await pub.getBalance({ address: B.account.address });
  step("unwrap settled on chain: 2 ML-DSA-87 node signatures over a settlement-proven digest", {
    plaintext: receipt[1].toString(), ctDigest: receipt[2], batchId: Number(receipt[3]), signers: receipt[5].toString(2), receiptHash: receipt[7], qorReceivedWei: (after - before + unwrapGas).toString(),
  });
  if (after - before + unwrapGas !== parseEther("1")) throw new Error(`bob received ${after - before + unwrapGas} wei, want 1 QOR`);

  // 5. Mandate: an agent pays under a limit it cannot read
  const md = abi("SpendMandate");
  const AG = clients(network, keys.agent);
  const mdSend = async (who, fn, args, value) => {
    const hash = await who.wallet.writeContract({ address: dep.mandate, abi: md, functionName: fn, args, value, gas: 8_000_000n });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`mandate.${fn} reverted (${hash})`);
    return r;
  };
  await mdSend(A, "fund", [], parseEther("2"));
  const lim = await submitInput(RELAYER, { ty: 5, list: await encrypt(5, 1_000_000n, A.account.address, dep.mandate), user: A.account.address, app: dep.mandate });
  rc = await mdSend(A, "setLimit", [lim.handle, lim.proof]);
  step("mandate: alice funds 2 QOR and sets an encrypted 1 QOR limit for her agent", { tx: rc.transactionHash });
  const pays = [];
  for (const amt of [400_000n, 800_000n, 500_000n]) {
    const inp = await submitInput(RELAYER, { ty: 5, list: await encrypt(5, amt, AG.account.address, dep.mandate), user: AG.account.address, app: dep.mandate });
    rc = await mdSend(AG, "pay", [B.account.address, inp.handle, inp.proof]);
    pays.push({ asked: amt.toString(), tx: rc.transactionHash, gas: rc.gasUsed.toString() });
  }
  step("mandate: the agent pays bob 0.4, then tries 0.8 (over what is left), then 0.5 QOR; every call succeeds", { pays });
  const remainingHandle = await pub.readContract({ address: dep.mandate, abi: md, functionName: "remaining" });
  let agentRefused = null;
  try {
    await pub.simulateContract({ account: AG.account, address: dep.oracle, abi: abi("FhishDecryptionOracle"), functionName: "requestUserDecryption", args: [remainingHandle] });
  } catch (e) {
    agentRefused = `${e.cause?.data?.errorName ?? e.shortMessage ?? e.message.split("\n")[0]}`;
  }
  if (!agentRefused) throw new Error("the agent was able to request a decryption of its own limit");
  await settled();
  const left = await userDecrypt({ network, pub, wallet: A.wallet, dep, handle: remainingHandle, sealKeys: users.alice.sealKeys, nodeUrls, committeeKeyHashes });
  b = await balance(users.bob);
  step("mandate: alice decrypts what is left; the agent cannot even ask", { remaining: left.value.toString(), bobBalance: b.value.toString(), agentRequestRefused: agentRefused.slice(0, 120) });
  if (left.value !== 100_000n || b.value !== 1_400_000n) throw new Error(`mandate: remaining ${left.value}, bob ${b.value}; want 100000 and 1400000`);

  // 6. Score: the lender learns approve/deny, the applicant reads the score
  const sc = abi("EncryptedScore");
  const applicants = [["alice", A, [120n, 90n, 40n]], ["bob", B, [50n, 30n, 20n]]];
  const decisions = {};
  for (const [name, c, features] of applicants) {
    const ins = [];
    for (const x of features) ins.push(await submitInput(RELAYER, { ty: 5, list: await encrypt(5, x, c.account.address, dep.score), user: c.account.address, app: dep.score }));
    const hash = await c.wallet.writeContract({ address: dep.score, abi: sc, functionName: "submit", args: [ins.map((i) => i.handle), ins.map((i) => i.proof)], gas: 12_000_000n });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`score.submit reverted (${hash})`);
    decisions[name] = { tx: hash, gas: r.gasUsed.toString(), requestId: (await pub.readContract({ address: dep.score, abi: sc, functionName: "latest", args: [c.account.address] })) };
  }
  step("score: alice and bob submit three encrypted features each", { decisions: Object.fromEntries(Object.entries(decisions).map(([k, v]) => [k, { tx: v.tx, gas: v.gas }])) });
  await settled();
  for (const [name] of applicants) {
    const app = await waitFor(`decision for ${name}`, async () => {
      const a = await pub.readContract({ address: dep.score, abi: sc, functionName: "applications", args: [decisions[name].requestId] });
      return a[3] ? a : null;
    });
    decisions[name].approved = app[4];
    decisions[name].scoreHandle = app[1];
  }
  const aliceScore = await userDecrypt({ network, pub, wallet: A.wallet, dep, handle: decisions.alice.scoreHandle, sealKeys: users.alice.sealKeys, nodeUrls, committeeKeyHashes });
  step("score: the decisions settle on chain; only alice can decrypt her score", { aliceApproved: decisions.alice.approved, bobApproved: decisions.bob.approved, aliceScore: aliceScore.value.toString() });
  if (!decisions.alice.approved || decisions.bob.approved || aliceScore.value !== 840n) throw new Error("score: wrong decisions or score");

  // 7. fraud drill
  const seqNow = Number(await pub.readContract({ address: dep.executor, abi: abi("FhishExecutor"), functionName: "seq" }));
  await cop.setCorruptSeq(seqNow + 2); // wrap records asEuint64(units) at seq+1 and the balance add at seq+2
  rc = await send(A, "wrap", [], parseEther("1"));
  step("fraud drill: the coprocessor is told to post a wrong digest for the next wrap", { corruptSeq: seqNow + 2, tx: rc.transactionHash });
  await waitFor("the corrupted batch", async () => {
    const next = await pub.readContract({ address: dep.settlement, abi: abi("FhishSettlement"), functionName: "nextSeq" });
    return Number(next) > seqNow + 2;
  });
  const watcher = keys.watcher;
  const watcherBefore = await pub.getBalance({ address: clients(network, watcher).account.address });
  const r1 = EXTERNAL ? dockerScan({ challenge: true, watcherKey: watcher }) : await scan({ network, challenge: true, privateKey: watcher, coprocessorUrl: RELAYER });
  step(EXTERNAL ? "watchtower (pinned relayer image) re-runs every op and challenges" : "watchtower re-runs every op with its own engine and challenges", { opsChecked: r1.opsChecked, ok: r1.ok, mismatches: r1.mismatches, challenges: r1.challenges });
  if (!r1.challenges.length) throw new Error("the watchtower did not challenge the corrupted batch");
  const st = abi("FhishSettlement");
  const resolved = await waitFor("committee verdict", async () => {
    const c = await pub.readContract({ address: dep.settlement, abi: st, functionName: "challenges", args: [0n] });
    return c[6] ? c : null;
  }, 300_000);
  const watcherAfter = await pub.getBalance({ address: clients(network, watcher).account.address });
  step("committee ruled fraud (FHE eq of posted vs recomputed, threshold-decrypted to one bit)", { fraud: resolved[7], watcherGainWei: (watcherAfter - watcherBefore).toString() });
  if (!resolved[7]) throw new Error("the committee did not rule fraud");
  await settled();
  const idx = await chainIndex(pub, dep);
  step("honest results re-posted after the rewind", { batches: idx.batches.map((x) => ({ id: x.id, from: x.fromSeq, to: x.toSeq, status: x.status })) });
  const r2 = EXTERNAL ? dockerScan({ challenge: false }) : await scan({ network, challenge: false, coprocessorUrl: RELAYER });
  step("watchtower re-scan of live batches", { opsChecked: r2.opsChecked, ok: r2.ok, mismatches: r2.mismatches.length });
  if (r2.mismatches.length) throw new Error("live batches still disagree with the re-run");
  a = await balance(users.alice);
  step("alice's balance after the drill", { value: a.value.toString() });
  if (a.value !== 4_500_000n) throw new Error(`alice ${a.value}, want 4500000`);
  if (EXTERNAL) {
    // A watchtower on a different engine build (macOS host vs the Linux image) sees noise-bit differences. The
    // committee must not punish those: it compares the ciphertexts with FHE eq and decrypts one bit.
    rc = await send(A, "wrap", [], parseEther("0.5"));
    await waitFor("a pending batch", async () => {
      const seq = await pub.readContract({ address: dep.executor, abi: abi("FhishExecutor"), functionName: "seq" });
      const next = await pub.readContract({ address: dep.settlement, abi: abi("FhishSettlement"), functionName: "nextSeq" });
      return next > seq;
    });
    const before2 = await pub.getBalance({ address: clients(network, watcher).account.address });
    const r3 = await scan({ network, challenge: true, privateKey: watcher, coprocessorUrl: RELAYER });
    const cross = { opsChecked: r3.opsChecked, ok: r3.ok, mismatches: r3.mismatches.length, challenges: r3.challenges.length };
    if (r3.challenges.length) {
      const cid = BigInt((await pub.readContract({ address: dep.settlement, abi: abi("FhishSettlement"), functionName: "challengeCount" })) - 1n);
      const ruled = await waitFor("committee ruling on the cross-build challenge", async () => {
        const c = await pub.readContract({ address: dep.settlement, abi: abi("FhishSettlement"), functionName: "challenges", args: [cid] });
        return c[6] ? c : null;
      }, 300_000);
      const after2 = await pub.getBalance({ address: clients(network, watcher).account.address });
      cross.ruling = ruled[7] ? "fraud" : "not fraud";
      cross.watcherLostWei = (before2 - after2).toString();
      if (ruled[7]) throw new Error("the committee punished a noise-only difference");
    }
    step("a watchtower on a different engine build (macOS) challenges a noise-bit difference; the committee re-runs on the pinned build, rules no fraud, and the challenger loses the bond", cross);
    await settled();
    a = await balance(users.alice);
    step("alice's balance after the extra wrap", { value: a.value.toString() });
    if (a.value !== 5_000_000n) throw new Error(`alice ${a.value}, want 5000000`);
  }
  await runUseCases({ network, dep, users, keys, pub, nodeUrls, committeeKeyHashes, relayer: RELAYER, settled, mine, waitFor, step });
  proof.deployment = { executor: dep.executor, committee: dep.committee, settlement: dep.settlement, oracle: dep.oracle, sealKeys: dep.sealKeys, token: dep.token, mandate: dep.mandate, score: dep.score };

  proof.devchain = await pub.request({ method: "qore_devStats" });
  proof.coprocessor = EXTERNAL ? (await (await fetch(`${RELAYER}/status`)).json()).stats : cop.stats;
  proof.nodes = EXTERNAL ? await Promise.all(nodeUrls.map(async (u) => (await (await fetch(`${u}/status`)).json()).stats)) : services.slice(1).map((s) => s.stats);
  proof.result = "pass";
  step("done");
} catch (e) {
  proof.result = "fail";
  proof.error = e.stack ?? e.message;
  log("e2e", "FAILED", { error: e.message });
  process.exitCode = 1;
} finally {
  proof.finishedAt = new Date().toISOString();
  proof.seconds = +((Date.now() - T0) / 1000).toFixed(1);
  fs.mkdirSync(path.join(ROOT, "docs", "proof"), { recursive: true });
  const name = EXTERNAL ? "docker-e2e.json" : "local-e2e.json";
  const raw = JSON.stringify(proof, (_, v) => typeof v === "bigint" ? v.toString() : v, 1);
  fs.mkdirSync(path.join(ROOT, ".data", "proof"), {recursive:true, mode:0o700});
  fs.writeFileSync(path.join(ROOT, ".data", "proof", name), raw, {mode:0o600});
  const { publicReport } = await import("../../../scripts/privacy/publication.mjs");
  fs.writeFileSync(path.join(ROOT, "docs", "proof", name), JSON.stringify(publicReport(name,JSON.parse(raw)),null,1));
  for (const s of services) await s.close().catch(() => {});
  await devchain?.close();
  setTimeout(() => process.exit(), 500);
}
