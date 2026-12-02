// The Fhish coprocessor.
//
//  * Input gateway (POST /input): a user's CompactCiphertextList is expanded under the network key, stored by its
//    sha3-256 digest, and attested with the coprocessor's ML-DSA-87 key so the executor accepts it on chain.
//  * Evaluator: follows the executor's FheOp events in order and evaluates each with tfhe-rs (the engine process).
//  * Settlement: every few seconds it posts the new results as one batch (Merkle root of seq/handle/digest), signed
//    with ML-DSA-87, and keeps the leaves so anyone can fetch proofs (GET /batch/:id, GET /handle/:h).
//  * Ciphertext store (GET /ct/:digest): watchtowers and decryption nodes fetch ciphertexts and check their digest.
//
// FHISH_CORRUPT_SEQ=<n> makes it post a real ciphertext of a wrong value (result + 7) for euint64 operation n. It exists only for the fraud-proof drill
// (scripts/e2e.mjs) and is printed loudly at startup.
import { importCheckpoint, requireSequence } from "./checkpoint.mjs";
import { dianaBatchCapacity, prepareBatch } from "./rdk-batch.mjs";
import { inputProofDomain, inputProofScheme } from "./shared.mjs";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { keccak256, toHex } from "viem";
import {
  Engine, OPS, abi, chainIndex, engineRequestFor, clients, getLogsChunked, hx, leaf, loadDeployment, log, merkleProof, mldsaKeys, raw,
  readJsonBody, readSecret, send, signDigest, ROOT,
} from "./lib.mjs";

export async function startCoprocessor({ network = "local", port = 8701, privateKey, connection, dataDir, batchEveryMs = 3000, corruptSeq = null, deployment }) {
  const dep = deployment ?? loadDeployment(network);
  const daCapacity = network === "diana" ? await dianaBatchCapacity() : Infinity;
  const dir = dataDir ?? path.join(ROOT, ".data", network);
  const store = path.join(dir, "coprocessor", "ct");
  fs.mkdirSync(store, { recursive: true });
  const stateFile = path.join(dir, "coprocessor", "state.json");
  const keys = mldsaKeys(readSecret(path.join(dir, "keys", "coprocessor.mldsa.seed")));
  const pkHex = toHex(keys.publicKey);
  if (keccak256(pkHex) !== dep.coprocessorKeyHash) throw new Error("coprocessor ML-DSA key does not match the deployed executor");
  const { pub, wallet, account } = connection ?? clients(network, privateKey);
  const tfheDir = path.join(dir, "keys", "tfhe");
  const epoch = JSON.parse(fs.readFileSync(path.join(tfheDir, "key_set.json"), "utf8"));
  const proven = epoch.input_proof === inputProofScheme;
  const verifierBinary = process.env.FHISH_INPUT_VERIFIER;
  if (verifierBinary && !proven) throw new Error("Hosted input verifier requires a proof-enabled epoch");
  if (!proven && (epoch.input_proof !== undefined || !epoch.params.startsWith("tfhe-rs 1.8.2 default ("))) {
    throw new Error("Unknown input proof parameters for this key set");
  }
  const scheme = proven ? inputProofScheme : "legacy";
  if ((dep.inputProofScheme ?? "legacy") !== scheme) throw new Error("Deployment and verifier input schemes differ");
  if (proven) {
    for (const [file, pin] of [["public_key.bin", dep.inputKeyHash], ["crs.bin", dep.inputCrsHash]]) {
      if (keccak256(fs.readFileSync(path.join(tfheDir, file))) !== pin)
        throw new Error("Verifier public material differs from deployment: " + file);
    }
  }
  if (dep.keySetId && dep.keySetId !== epoch.key_set_id) throw new Error("Deployment and verifier key sets differ");
  const chainId = await pub.getChainId();
  if (chainId !== dep.chainId) throw new Error("RPC and input verifier chain IDs differ");
  const engine = new Engine({ keys: tfheDir, store, name: "coprocessor-engine" });
  await engine.start();
  // Keep the historical evaluator binary for deterministic settlement and replay.
  const verifier = verifierBinary
    ? new Engine({ keys: tfheDir, store, binary: verifierBinary, lazy: true, name: "input-verifier" })
    : engine;
  if (verifier !== engine) await verifier.start();
  if (corruptSeq != null) log("coprocessor", `!!! CORRUPT MODE: will post a wrong digest for op ${corruptSeq} (fraud-proof drill only)`);

  const exAbi = abi("FhishExecutor");
  const stAbi = abi("FhishSettlement");
  const opEvent = exAbi.find((x) => x.type === "event" && x.name === "FheOp");
  const s = fs.existsSync(stateFile)
    ? JSON.parse(fs.readFileSync(stateFile, "utf8"))
    : { fromBlock: dep.deployedAt, ops: [], handles: {}, batches: [] };
  const save = () => fs.writeFileSync(stateFile + ".tmp", JSON.stringify(s)) || fs.renameSync(stateFile + ".tmp", stateFile);
  const stats = { evaluated: 0, inputs: 0, batches: 0, evalMs: 0, errors: 0 };

  const executorRead = (functionName,args,block) => pub.readContract({
    address: dep.executor, abi: exAbi, functionName, args, blockNumber: BigInt(block),
  });
  await importCheckpoint(path.join(dir, "coprocessor", "recovery.pending.json"), s, save, engine, executorRead);

  // The chain may have accepted a batch just before the process lost its receipt or checkpoint.
  // Rebuild its proof-serving state from the signed leaves rather than resubmitting the range.
  async function recoverPostedBatches() {
    const count = Number(await pub.readContract({ address: dep.settlement, abi: stAbi, functionName: "batchCount" }));
    if (s.batches.length === count && s.batches.filter(Boolean).length === count) return;
    const { batches } = await chainIndex(pub, dep);
    for (const b of batches) {
      if (s.batches[b.id]) continue;
      const receipt = await pub.getTransactionReceipt({ hash: b.tx });
      s.batches[b.id] = { id: b.id, fromSeq: b.fromSeq, toSeq: b.toSeq, root: b.root, leaves: b.leaves,
        tx: b.tx, block: b.block, gasUsed: receipt.gasUsed.toString(), invalid: b.status === "Invalid" };
    }
    save();
  }

  async function evaluate(ev) {
    const { seq, op, a, b, c, result } = ev.args;
    const name = OPS[op];
    let digest;
    const t = Date.now();
    if (name === "trivial") {
      digest = (await engine.request({ cmd: "trivial", ty: Number(BigInt(b)), value: BigInt(a).toString() })).digest;
    } else if (name === "input") {
      if (!(await engine.request({ cmd: "has", digest: raw(a) })).has) throw new Error(`input ciphertext ${a} was never submitted`);
      digest = raw(a);
    } else {
      const d = (h) => {
        const x = s.handles[h];
        if (!x) throw new Error(`no ciphertext for operand ${h}`);
        return x;
      };
      digest = (await engine.request(engineRequestFor({ op: name, a, b, c }, d))).digest;
    }
    stats.evalMs += Date.now() - t;
    stats.evaluated++;
    let posted = hx(digest);
    if (corruptSeq != null && Number(seq) === corruptSeq) {
      // Drill: post a REAL ciphertext of a wrong value (result + 7), the fraud a dishonest coprocessor would try.
      const seven = await engine.request({ cmd: "trivial", ty: 5, value: "7" });
      posted = hx((await engine.request({ cmd: "op", op: "add", a: digest, b: seven.digest })).digest);
      log("coprocessor", "!!! drill: posting a wrong ciphertext", { seq: Number(seq), honest: hx(digest), posted });
    }
    s.handles[result] = digest;
    s.ops.push({ seq: Number(seq), op: name, a, b, c, result, digest: hx(digest), posted, block: Number(ev.blockNumber) });
  }

  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const head = await pub.getBlockNumber();
      if (BigInt(s.fromBlock) <= head) {
        const evs = await getLogsChunked(pub, { address: dep.executor, event: opEvent, fromBlock: BigInt(s.fromBlock), toBlock: head });
        evs.sort((x, y) => Number(x.args.seq - y.args.seq));
        for (const ev of evs) {
          if (s.ops.length && Number(ev.args.seq) <= s.ops[s.ops.length - 1].seq) continue;
          requireSequence((s.ops.at(-1)?.seq ?? 0) + 1, Number(ev.args.seq));
          await evaluate(ev);
        }
        // A nested native call can also omit the final event in a block.
        const observed = s.ops.at(-1)?.seq ?? 0;
        const committed = Number(await executorRead("seq", [], head));
        if (committed > observed) requireSequence(observed + 1, committed + 1);
        s.fromBlock = Number(head) + 1;
        save();
      }
      await maybePost();
    } catch (e) {
      stats.errors++;
      log("coprocessor", "tick failed", { error: e.message });
    } finally {
      busy = false;
    }
  }

  let lastPost = 0;
  let retrySize;
  async function maybePost() {
    await recoverPostedBatches();
    // A rewind and its invalidation events must come from the same block before we sign replacement leaves.
    const settlementBlock = await pub.getBlockNumber();
    await watchInvalidations(settlementBlock);
    const nextSeq = Number(await pub.readContract({ address: dep.settlement, abi: stAbi, functionName: "nextSeq", blockNumber: settlementBlock }));
    // Wait for an earlier posting of this range to be marked invalid before replacing it.
    if (s.batches.some((b) => b && !b.invalid && b.fromSeq <= nextSeq && nextSeq <= b.toSeq)) return;
    const pending = s.ops.filter((o) => o.seq >= nextSeq);
    if (!pending.length || Date.now() - lastPost < batchEveryMs) return;
    pending.forEach((op,i) => requireSequence(nextSeq + i, op.seq));
    const { gasLimit } = await pub.getBlock();
    // Even the event alone costs 512 gas per pair of bytes32 values. Bound work before hashing and signing.
    const todo = pending.slice(0, Math.min(daCapacity, retrySize ?? Infinity, Math.max(1, Number(gasLimit / 512n))));

    // After a fraud proof the chain rewinds nextSeq; from then on only honest digests are posted.
    const digestOf = (o) => (s.honest ? o.digest : o.posted);
    const results = todo.map((o) => o.result);
    const digests = todo.map(digestOf);
    const toSeq = todo[todo.length - 1].seq;
    const batchId = Number(await pub.readContract({ address: dep.settlement, abi: stAbi, functionName: "batchCount", blockNumber: settlementBlock }));
    const { root, dataHash } = prepareBatch(dep, batchId, nextSeq, results, digests);
    const opsAcc = await pub.readContract({ address: dep.executor, abi: exAbi, functionName: "accAt", args: [BigInt(toSeq)] });
    const digest = await pub.readContract({ address: dep.settlement, abi: stAbi, functionName: "batchDigest", args: [BigInt(batchId), BigInt(nextSeq), BigInt(toSeq), opsAcc, root] });
    const sig = signDigest(keys.secretKey, digest);
    const bond = await pub.readContract({ address: dep.settlement, abi: stAbi, functionName: "coprocessorBond" });
    if (bond === 0n) {
      log("coprocessor", "no bond posted (slashed?): re-bonding before posting");
      const h = await wallet.writeContract({ address: dep.settlement, abi: stAbi, functionName: "postBond", value: BigInt(dep.coprocessorBondWei) });
      await pub.waitForTransactionReceipt({ hash: h });
    }
    const call = { address: dep.settlement, abi: stAbi, functionName: "postBatch", args: [BigInt(toSeq), results, digests, pkHex, sig] };
    let gas = 3_000_000n + 12_000n * BigInt(todo.length);
    if (gas > gasLimit) {
      try {
        const estimate = await pub.estimateContractGas({ ...call, account, gas: gasLimit });
        gas = estimate < gasLimit ? estimate : gasLimit;
      } catch (err) {
        if (todo.length === 1 || !/out of gas|exceeds.*gas|gas.*exceed/i.test(err.message)) throw err;
        retrySize = Math.ceil(todo.length / 2);
        return;
      }
    }
    const hash = await wallet.writeContract({ ...call, gas });
    const rc = await pub.waitForTransactionReceipt({ hash });
    if (rc.status !== "success") {
      if (rc.gasUsed === gas && todo.length > 1) retrySize = Math.ceil(todo.length / 2);
      throw new Error(`postBatch reverted (${hash})`);
    }
    retrySize = undefined;
    const usedLeaves = todo.map((o) => ({ seq: o.seq, result: o.result, digest: digestOf(o) }));
    s.batches[batchId] = { id: batchId, fromSeq: nextSeq, toSeq, root, rdkDataHash: dataHash, leaves: usedLeaves, tx: hash, block: Number(rc.blockNumber), gasUsed: rc.gasUsed.toString() };
    save();
    stats.batches++;
    lastPost = Date.now();
    log("coprocessor", "batch posted", { batchId, fromSeq: nextSeq, toSeq, ops: todo.length, tx: hash, gas: rc.gasUsed.toString() });
  }

  // A fraud proof invalidated batches: mark them, stop corrupting, and let maybePost re-post the rewound range.
  async function watchInvalidations(toBlock) {
    const ev = stAbi.find((x) => x.type === "event" && x.name === "BatchesInvalidated");
    const logs = await getLogsChunked(pub, { address: dep.settlement, event: ev, fromBlock: BigInt(dep.deployedAt), toBlock });
    if (logs.length <= (s.invalidationsSeen ?? 0)) return;
    for (const l of logs.slice(s.invalidationsSeen ?? 0)) {
      for (let i = Number(l.args.fromBatchId); i <= Number(l.args.toBatchId); i++) if (s.batches[i]) s.batches[i].invalid = true;
      log("coprocessor", "batches invalidated by a fraud proof: re-posting honest results", { fromBatch: Number(l.args.fromBatchId), rewoundTo: Number(l.args.rewoundTo) });
    }
    s.invalidationsSeen = logs.length;
    s.honest = true;
    corruptSeq = null;
    save();
  }

  async function attestInput({ ty, list, user, app }) {
    const metadata = inputProofDomain({chainId, executor:dep.executor, user, app, ty});
    let r;
    try {
      r = proven ? await verifier.request({ cmd: "verify-input", ty, list, metadata })
        : await engine.request({ cmd: "input", ty, list });
    } catch (cause) {
      throw Object.assign(new Error("Input verification failed", {cause}), {statusCode: 400});
    }
    const ctDigest = hx(r.digest);
    const handle = await pub.readContract({ address: dep.executor, abi: exAbi, functionName: "inputHandleOf", args: [ctDigest, user, app, ty] });
    const d = await pub.readContract({ address: dep.executor, abi: exAbi, functionName: "inputAttestationDigest", args: [handle, ctDigest, user, app] });
    const sig = signDigest(keys.secretKey, d);
    const { encodeAbiParameters } = await import("viem");
    const proof = encodeAbiParameters([{ type: "bytes32" }, { type: "bytes" }, { type: "bytes" }], [ctDigest, pkHex, sig]);
    stats.inputs++;
    return { handle, proof, ctDigest, scheme, bytes: r.bytes, expandMs: r.ms };
  }

  function handleInfo(h) {
    const o = s.ops.find((x) => x.result === h);
    if (!o) return null;
    const b = s.batches.find((x) => x && o.seq >= x.fromSeq && o.seq <= x.toSeq && !x.invalid);
    const out = { seq: o.seq, op: o.op, digest: o.digest };
    if (b) {
      const i = b.leaves.findIndex((l) => l.seq === o.seq);
      out.batchId = b.id;
      out.postedDigest = b.leaves[i].digest;
      out.proof = merkleProof(b.leaves.map((l) => leaf(l.seq, l.result, l.digest)), i);
    }
    return out;
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") return send(res, 204, {});
      const url = new URL(req.url, "http://x");
      if (req.method === "POST" && url.pathname === "/input") {
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        if (proven && body?.scheme !== inputProofScheme) return send(res,400,{error:"Expected input proof scheme " + inputProofScheme});
        if (![0, 5].includes(body.ty) || !/^0x[0-9a-fA-F]{40}$/.test(body.user ?? "") || !/^0x[0-9a-fA-F]{40}$/.test(body.app ?? "")) {
          return send(res, 400, { error: "need ty (0 or 5), user and app addresses, and list (hex)" });
        }
        return send(res, 200, await attestInput(body));
      }
      let m;
      if ((m = url.pathname.match(/^\/ct\/(?:0x)?([0-9a-f]{64})$/))) {
        const f = path.join(store, `${m[1]}.ct`);
        if (!fs.existsSync(f)) return send(res, 404, { error: "unknown ciphertext" });
        res.writeHead(200, { "content-type": "application/octet-stream", "access-control-allow-origin": "*" });
        return fs.createReadStream(f).pipe(res);
      }
      if ((m = url.pathname.match(/^\/batch\/(\d+)$/))) {
        const batch = s.batches[+m[1]];
        if (!batch) return send(res, 404, { error: "unknown batch" });
        // Older checkpoints and event-log recovery contain the signed leaves but no RDK commitment.
        if (!batch.rdkDataHash) {
          const prepared = prepareBatch(dep, batch.id, batch.fromSeq,
            batch.leaves.map((l) => l.result), batch.leaves.map((l) => l.digest));
          if (prepared.root !== batch.root) throw new Error("Stored leaves differ from the signed batch root");
          batch.rdkDataHash = prepared.dataHash;
        }
        return send(res, 200, batch);
      }
      if ((m = url.pathname.match(/^\/handle\/(0x[0-9a-f]{64})$/))) {
        const info = handleInfo(m[1]);
        return send(res, info ? 200 : 404, info ?? { error: "unknown handle" });
      }
      if (req.method === "POST" && url.pathname === "/drill/corrupt") {
        // Fraud-proof drill only: refused unless FHISH_ENABLE_DRILL=1 was set when the service started.
        if (process.env.FHISH_ENABLE_DRILL !== "1") return send(res, 403, { error: "drill disabled" });
        const { seq } = await readJsonBody(req);
        corruptSeq = Number(seq);
        log("coprocessor", `!!! CORRUPT MODE armed for op ${corruptSeq} (fraud-proof drill)`);
        return send(res, 200, { armed: corruptSeq });
      }
      if (url.pathname === "/keys/crs" && proven) {
        res.writeHead(200, { "content-type": "application/octet-stream", "access-control-allow-origin": "*" });
        return fs.createReadStream(path.join(tfheDir, "crs.bin")).pipe(res);
      }
      if (url.pathname === "/keys/public") {
        // the network's compact public key, for client-side (browser WASM) encryption
        res.writeHead(200, { "content-type": "application/octet-stream", "access-control-allow-origin": "*" });
        return fs.createReadStream(path.join(dir, "keys", "tfhe", "public_key.bin")).pipe(res);
      }
      if (url.pathname === "/ops") return send(res, 200, s.ops.slice(-200).map(({ posted, ...o }) => o));
      if (url.pathname === "/status") {
        return send(res, 200, {
          network, inputProofScheme: scheme, inputKeyHash: dep.inputKeyHash, inputCrsHash: dep.inputCrsHash,
          executor: dep.executor, settlement: dep.settlement, coprocessor: account.address, mldsaKeyHash: keccak256(pkHex),
          ops: s.ops.length, batches: s.batches.filter(Boolean).length, stats, corruptMode: corruptSeq != null,
        });
      }
      return send(res, 404, { error: "not found" });
    } catch (e) {
      return send(res, e.statusCode ?? 500, { error: e.message });
    }
  });
  await new Promise((r) => server.listen(port, process.env.FHISH_HOST ?? "127.0.0.1", r));
  const loop = setInterval(tick, network === "diana" ? 5000 : 1000);
  log("coprocessor", "listening", { port, network, account: account.address });
  return {
    port: server.address().port, stats, state: s, pkHex,
    /** Fraud-proof drill only: post a wrong digest for operation `seq`. */
    setCorruptSeq: (seq) => {
      corruptSeq = seq;
      log("coprocessor", `!!! CORRUPT MODE armed for op ${seq} (fraud-proof drill)`);
    },
    close: async () => {
      clearInterval(loop);
      if (verifier !== engine) verifier.stop();
      engine.stop();
      await new Promise((r) => server.close(r));
    },
  };
}

if (process.argv[1] && path.basename(process.argv[1]) === "coprocessor.mjs" && import.meta.url.endsWith("/coprocessor.mjs")) {
  const network = process.env.FHISH_NETWORK ?? "local";
  const pk = process.env.FHISH_COPROCESSOR_KEY;
  if (!pk) throw new Error("Setup required: FHISH_COPROCESSOR_KEY (EVM private key of the coprocessor account) is not set");
  await startCoprocessor({ network, privateKey: pk, port: Number(process.env.PORT ?? 8701), corruptSeq: process.env.FHISH_CORRUPT_SEQ ? Number(process.env.FHISH_CORRUPT_SEQ) : null });
}
