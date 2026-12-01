// A Fhish decryption node: one of three, holding two of the three additive shares of the TFHE key.
//
// Public decryption: for each on-chain DecryptionRequested whose ciphertext is final in settlement, the node fetches
// the ciphertext (checked against the on-chain digest), computes its partials, gets the missing share's partial from
// a peer, combines, and signs (ML-DSA-87) the value bound to request, handle and digest. Two signatures settle it
// on chain (the node whose turn it is relays `fulfill`).
//
// Challenges: for each open challenge the node re-runs the disputed operation with the public server key. Same
// digest: no fraud. Different digest: it computes FHE eq(posted, recomputed) (euint64 or ebool) and the nodes
// threshold-decrypt that one bit, so a noise-only difference is not punished and no value is revealed. A posted
// ciphertext nobody can fetch counts as fraud.
//
// User decryption: POST /user-decrypt {id} answers an on-chain UserDecryptionRequested with this node's partials
// sealed (QoreSeal, ML-KEM-1024 + X25519) to the user's registered key and signed with ML-DSA-87.
//
// Peers serve partials only for ciphertexts they can justify themselves: an on-chain public request, or the eq
// ciphertext of an open challenge that they recomputed. A node is never a decryption oracle for arbitrary data.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { encodeAbiParameters, keccak256, toHex, hexToBytes } from "viem";
import { seal, envelopeToText } from "@qorechain/qoreseal";
import {
  Engine, ROOT, abi, chainIndex, claimFor, engineRequestFor, operandHandles, clients, fetchCiphertext, getLogsChunked, hx, loadDeployment, log, mldsaKeys,
  raw, readJsonBody, readSecret, send, signDigest, verifyDigest,
} from "./lib.mjs";

import { nodeSealKeys, openNodeShares } from "./custody.mjs";
import { mergePartials } from "./shared.mjs";

const SEAL_CHAIN = { local: "fhish-devchain", diana: "qorechain-diana" };

export async function startNode({ network = "local", index, port, peers, coprocessorUrl, privateKey, connection, dataDir, pollMs = 1500, deployment }) {
  const dep = deployment ?? loadDeployment(network);
  const dir = dataDir ?? path.join(ROOT, ".data", network);
  const me = path.join(dir, "keys", `node${index}`);
  const mldsa = mldsaKeys(readSecret(path.join(me, "mldsa.seed")));
  const pkHex = toHex(mldsa.publicKey);
  const kem = nodeSealKeys(me);
  const { pub, wallet, account } = connection ?? clients(network, privateKey);
  const cm = abi("FhishCommittee");
  const onchainKey = await pub.readContract({ address: dep.committee, abi: cm, functionName: "nodeKeyHash", args: [BigInt(index)] });
  if (onchainKey !== keccak256(pkHex)) throw new Error(`node ${index}: ML-DSA key is not the committee's key ${index}`);

  if (fs.existsSync(path.join(me, "shares.json"))) throw Error("Remove legacy plaintext shares before starting this node");
  const store = path.join(dir, `node${index}`, "ct");
  fs.mkdirSync(store, { recursive: true });
  const publicKeys = path.join(dir, "keys", "tfhe");
  const engine = new Engine({ keys: publicKeys, store, nodeIndex: index, lazy: true, name: `node${index}-engine` });
  await engine.start(openNodeShares(network, index, me, kem));

  const or = abi("FhishDecryptionOracle");
  const st = abi("FhishSettlement");
  const reg = abi("SealKeyRegistry");
  const ev = (a, n) => a.find((x) => x.type === "event" && x.name === n);
  const partials = new Map(); // key -> {node, shares:{j: values}}, served to peers
  const sigs = new Map(); // key -> {plaintext/verdict..., sig}
  const done = new Set();
  const stats = { decrypted: 0, verdicts: 0, userDecrypts: 0, relayed: 0 };

  async function myPartials(digest, key) {
    if (!partials.has(key)) {
      const r = await engine.request({ cmd: "partial", digest: raw(digest) });
      const shares = Object.fromEntries(r.partials.map((p) => [p.share, p.values]));
      const body = { node: index, digest, key, shares };
      const sig = signDigest(mldsa.secretKey, keccak256(toHex(JSON.stringify(body))));
      partials.set(key, { ...body, sig });
    }
    return partials.get(key);
  }

  const peerKeys = new Map(); // node index -> public key hex, learnt from peers and checked against the committee
  async function peerGet(peer, url) {
    try {
      const r = await fetch(`${peer}${url}`);
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }
  async function peerKey(n, peer) {
    if (peerKeys.has(n)) return peerKeys.get(n);
    const info = await peerGet(peer, "/status");
    if (!info) return null;
    const want = await pub.readContract({ address: dep.committee, abi: cm, functionName: "nodeKeyHash", args: [BigInt(n)] });
    if (keccak256(info.mldsaPublicKey) !== want) throw new Error(`peer ${peer} does not hold committee key ${n}`);
    peerKeys.set(n, info.mldsaPublicKey);
    return info.mldsaPublicKey;
  }

  /** My partials plus a peer's for the share I lack; returns the combined value (as a decimal string). */
  async function thresholdDecrypt(digest, key) {
    const mine = await myPartials(digest, key);
    for (const peer of peers) {
      const theirs = await peerGet(peer, `/partials/${encodeURIComponent(key)}`);
      if (!theirs || theirs.digest !== digest || !theirs.shares[index]) continue;
      const pk = await peerKey(theirs.node, peer);
      const { sig, ...body } = theirs;
      if (!pk || !verifyDigest(pk, keccak256(toHex(JSON.stringify(body))), sig)) continue;
      let all;
      try {
        all = mergePartials([{ node: index, partials: mine.shares }, { node: theirs.node, partials: theirs.shares }]);
      } catch (err) {
        log(`node${index}`, "rejected inconsistent peer partials", { peer: theirs.node, reason: err.message });
        continue;
      }
      const r = await engine.request({ cmd: "combine", digest: raw(digest), partials: all });
      return r.value;
    }
    return null;
  }

  async function handlePublic(idx, reqEv) {
    const id = reqEv.args.id;
    const key = `req-${id}`;
    if (done.has(key)) return;
    const req = await pub.readContract({ address: dep.oracle, abi: or, functionName: "requests", args: [id] });
    if (req[4]) return void done.add(key);
    const claim = claimFor(idx, reqEv.args.handle);
    if (!claim?.batch?.final) return; // wait for settlement finality
    await fetchCiphertext(coprocessorUrl, claim.digest, store);
    const value = await thresholdDecrypt(claim.digest, key);
    if (value == null) return;
    const plaintext = BigInt(value);
    if (!sigs.has(key)) {
      const d = await pub.readContract({ address: dep.oracle, abi: or, functionName: "decryptionDigest", args: [id, reqEv.args.handle, claim.digest, plaintext] });
      sigs.set(key, { node: index, id: id.toString(), plaintext: value, digest: claim.digest, sig: signDigest(mldsa.secretKey, d) });
      stats.decrypted++;
      log(`node${index}`, "decrypted", { request: id.toString(), handle: reqEv.args.handle, plaintext: value });
    }
    // relay: the node whose turn it is (id mod 3), or anyone after 3 polls
    const mine = sigs.get(key);
    mine.polls = (mine.polls ?? 0) + 1;
    if (Number(id % 3n) !== index && mine.polls < 4) return;
    for (const peer of peers) {
      const other = await peerGet(peer, `/signature/${key}`);
      if (!other || other.plaintext !== value || other.digest !== claim.digest) continue;
      const opk = await peerKey(other.node, peer);
      const [a, b] = [mine, other].sort((x, y) => x.node - y.node);
      const pkOf = (n) => (n === index ? pkHex : opk);
      try {
        const hash = await wallet.writeContract({
          address: dep.oracle, abi: or, functionName: "fulfill",
          args: [id, plaintext, claim.digest, BigInt(claim.batch.id), claim.proof, [a.node, b.node], [pkOf(a.node), pkOf(b.node)], [a.sig, b.sig]],
          gas: 3_000_000n,
        });
        const rc = await pub.waitForTransactionReceipt({ hash });
        if (rc.status === "success") {
          stats.relayed++;
          done.add(key);
          log(`node${index}`, "fulfilled on chain", { request: id.toString(), tx: hash, gas: rc.gasUsed.toString(), signers: [a.node, b.node] });
        }
      } catch (e) {
        log(`node${index}`, "fulfill failed (another node may have relayed)", { request: id.toString(), error: e.shortMessage ?? e.message });
      }
      return;
    }
  }

  // Keep the large evaluation key out of the long-lived share holder. A dispute only needs
  // public material to replay the operation and write its encrypted equality bit to the store.
  const comparisons = new Map();
  let disputeEngine;
  async function compareChallenge(idx, seq, posted) {
    const op = idx.ops.find((o) => o.seq === seq);
    const operandDigest = (handle) => {
      const claim = claimFor(idx, handle);
      if (!claim?.digest) throw new Error(`no settled digest for operand ${handle}`);
      return claim.digest;
    };
    disputeEngine = new Engine({ keys: publicKeys, store, lazy: true, name: `node${index}-dispute` });
    try {
      await disputeEngine.start();
      let recomputed = op.a; // Inputs commit to their attested digest.
      if (op.op !== "input") {
        for (const h of operandHandles(op)) await fetchCiphertext(coprocessorUrl, operandDigest(h), store);
        recomputed = hx((await disputeEngine.request(engineRequestFor(op, operandDigest))).digest);
      }
      if (recomputed === posted) return { recomputed, fraud: false, how: "re-run gives the posted digest" };
      try {
        await fetchCiphertext(coprocessorUrl, posted, store);
      } catch {
        return { recomputed, fraud: true, how: "posted ciphertext is not available" };
      }
      const equality = await disputeEngine.request({ cmd: "op", op: "eq", a: raw(posted), b: raw(recomputed) });
      return { recomputed, equality: hx(equality.digest) };
    } finally {
      disputeEngine.stop();
      disputeEngine = undefined;
    }
  }

  async function handleChallenge(idx, chEv) {
    const cid = chEv.args.challengeId;
    const key = `ch-${cid}`;
    if (done.has(key)) return;
    const c = await pub.readContract({ address: dep.settlement, abi: st, functionName: "challenges", args: [cid] });
    if (c[6]) {
      comparisons.delete(key);
      done.add(key);
      return;
    }
    if (!sigs.has(key)) {
      if (!comparisons.has(key)) comparisons.set(key, await compareChallenge(idx, Number(c[1]), c[3]));
      const comparison = comparisons.get(key);
      const { recomputed, equality } = comparison;
      let { fraud, how } = comparison;
      if (equality) {
        const bit = await thresholdDecrypt(equality, `${key}-eq-${equality}`);
        if (bit == null) return;
        fraud = bit !== "1";
        how = `FHE eq(posted, recomputed) decrypts to ${bit}`;
      }
      const d = await pub.readContract({ address: dep.settlement, abi: st, functionName: "verdictDigest", args: [cid, fraud, recomputed] });
      sigs.set(key, { node: index, fraud, correct: recomputed, how, sig: signDigest(mldsa.secretKey, d) });
      comparisons.delete(key);
      stats.verdicts++;
      log(`node${index}`, "verdict", { challenge: cid.toString(), seq: Number(c[1]), fraud, how });
    }
    const mine = sigs.get(key);
    mine.polls = (mine.polls ?? 0) + 1;
    if (Number(cid % 3n) !== index && mine.polls < 4) return;
    for (const peer of peers) {
      const other = await peerGet(peer, `/signature/${key}`);
      if (!other || other.fraud !== mine.fraud || other.correct !== mine.correct) continue;
      const opk = await peerKey(other.node, peer);
      const [a, b] = [mine, other].sort((x, y) => x.node - y.node);
      const pkOf = (n) => (n === index ? pkHex : opk);
      try {
        const hash = await wallet.writeContract({
          address: dep.settlement, abi: st, functionName: "resolve",
          args: [cid, mine.fraud, mine.correct, [a.node, b.node], [pkOf(a.node), pkOf(b.node)], [a.sig, b.sig]], gas: 3_000_000n,
        });
        const rc = await pub.waitForTransactionReceipt({ hash });
        if (rc.status === "success") {
          done.add(key);
          stats.relayed++;
          log(`node${index}`, "challenge resolved on chain", { challenge: cid.toString(), fraud: mine.fraud, tx: hash });
        }
      } catch (e) {
        log(`node${index}`, "resolve failed (another node may have relayed)", { error: e.shortMessage ?? e.message });
      }
      return;
    }
  }

  // Which keys a peer may ask partials for: on-chain requests and the eq ciphertexts of challenges I recomputed.
  function mayServe(key) {
    return partials.has(key);
  }

  async function userDecrypt(id) {
    const reqs = await getLogsChunked(pub, { address: dep.oracle, event: ev(or, "UserDecryptionRequested"), fromBlock: BigInt(dep.deployedAt) });
    const r = reqs.find((x) => x.args.id === BigInt(id));
    if (!r) throw new Error(`no on-chain user decryption request ${id} (saw ${reqs.length} requests from block ${dep.deployedAt}, head ${await pub.getBlockNumber()}, ids ${reqs.map((x) => x.args.id).join(",")})`);
    const { handle, user, kemKeyHash } = r.args;
    const keys = await getLogsChunked(pub, { address: dep.sealKeys, event: ev(reg, "SealKeyRegistered"), fromBlock: BigInt(dep.deployedAt) });
    const k = keys.reverse().find((x) => x.args.account.toLowerCase() === user.toLowerCase() && keccak256(x.args.mlkemPublicKey) === kemKeyHash);
    if (!k) throw new Error(`no registered seal key ${kemKeyHash} for ${user}`);
    const idx = await chainIndex(pub, dep);
    const claim = claimFor(idx, handle);
    if (!claim?.batch?.final) throw new Error("the ciphertext is not settled yet: retry after the challenge window");
    await fetchCiphertext(coprocessorUrl, claim.digest, store);
    const p = await engine.request({ cmd: "partial", digest: raw(claim.digest) });
    const b = await engine.request({ cmd: "bodies", digest: raw(claim.digest) });
    const payload = { v: 1, requestId: String(id), handle, digest: claim.digest, node: index, ty: b.ty, encoding: b.encoding, bodies: b.bodies,
      partials: Object.fromEntries(p.partials.map((x) => [x.share, x.values])) };
    const envelope = seal({
      chainId: SEAL_CHAIN[network], purpose: "fhish-user-decrypt",
      recipients: [{ mlkemPublicKey: hexToBytes(k.args.mlkemPublicKey), x25519PublicKey: hexToBytes(k.args.x25519PublicKey) }],
      plaintext: new TextEncoder().encode(JSON.stringify(payload)), aad: new TextEncoder().encode(`${id}|${handle}|${user.toLowerCase()}`),
    });
    const envDigest = keccak256(encodeAbiParameters(
      [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }],
      ["FHISH_USERDEC_V1", BigInt(SEAL_CHAIN[network] === "qorechain-diana" ? 9800 : 98000), dep.oracle, BigInt(id), keccak256(envelope)],
    ));
    stats.userDecrypts++;
    log(`node${index}`, "user decryption sealed", { request: String(id), user, bytes: envelope.length });
    return { node: index, envelope: envelopeToText(envelope), signature: signDigest(mldsa.secretKey, envDigest), mldsaPublicKey: pkHex };
  }

  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const idx = await chainIndex(pub, dep);
      const reqs = await getLogsChunked(pub, { address: dep.oracle, event: ev(or, "DecryptionRequested"), fromBlock: BigInt(dep.deployedAt) });
      for (const r of reqs) await handlePublic(idx, r);
      const chs = await getLogsChunked(pub, { address: dep.settlement, event: ev(st, "BatchChallenged"), fromBlock: BigInt(dep.deployedAt) });
      for (const c of chs) await handleChallenge(idx, c);
    } catch (e) {
      log(`node${index}`, "tick failed", { error: e.message });
    } finally {
      busy = false;
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") return send(res, 204, {});
      const url = new URL(req.url, "http://x");
      let m;
      if ((m = url.pathname.match(/^\/partials\/(.+)$/))) {
        const key = decodeURIComponent(m[1]);
        return mayServe(key) ? send(res, 200, partials.get(key)) : send(res, 404, { error: "no partials for that key here" });
      }
      if ((m = url.pathname.match(/^\/signature\/(.+)$/))) {
        const s = sigs.get(decodeURIComponent(m[1]));
        if (!s) return send(res, 404, { error: "not signed yet" });
        const { polls, ...out } = s;
        return send(res, 200, out);
      }
      if (req.method === "POST" && url.pathname === "/user-decrypt") {
        const { id } = await readJsonBody(req);
        return send(res, 200, await userDecrypt(id));
      }
      if (url.pathname === "/status") {
        return send(res, 200, { node: index, network, account: account.address, mldsaPublicKey: pkHex, kemPublicKeyHash: keccak256(toHex(kem.mlkemPublicKey)), stats, shares: [0, 1, 2].filter((j) => j !== index) });
      }
      return send(res, 404, { error: "not found" });
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });
  await new Promise((r) => server.listen(port, process.env.FHISH_HOST ?? "127.0.0.1", r));
  const loop = setInterval(tick, pollMs);
  log(`node${index}`, "listening", { port, shares: [0, 1, 2].filter((j) => j !== index) });
  return { port, stats, close: async () => { clearInterval(loop); disputeEngine?.stop(); engine.stop(); await new Promise((r) => server.close(r)); } };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const index = Number(process.env.FHISH_NODE_INDEX);
  const pk = process.env.FHISH_NODE_KEY;
  if (!pk || Number.isNaN(index)) throw new Error("Setup required: FHISH_NODE_INDEX and FHISH_NODE_KEY (EVM key that relays results) must be set");
  await startNode({
    network: process.env.FHISH_NETWORK ?? "local", index, port: 8710 + index, privateKey: pk,
    peers: (process.env.FHISH_PEERS ?? "").split(",").filter(Boolean), coprocessorUrl: process.env.FHISH_COPROCESSOR ?? "http://127.0.0.1:8701",
  });
}
