// Shared pieces of the Fhish off-chain stack: paths, the engine process, ML-DSA-87 keys, Merkle trees, contracts.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { mldsa87 } from "@qorechain/pqc";
import {
  bytesToHex,
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeAbiParameters,
  hexToBytes,
  http,
  keccak256,
  concat,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const CONTRACTS_OUT = path.join(ROOT, "packages/contracts/out");

export function engineBinary() {
  const candidates = [
    process.env.FHISH_ENGINE,
    path.join(os.homedir(), "Library/Caches/fhish-target/release/fhish-engine"),
    path.join(ROOT, "packages/engine/target/release/fhish-engine"),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error(`fhish-engine binary not found (build packages/engine, or set FHISH_ENGINE). Tried: ${candidates.join(", ")}`);
  return found;
}

// ------------------------------------------------------------------ engine process (JSON lines)

export class Engine {
  constructor({ keys, store, shares, lazy = false, name = "engine" }) {
    this.args = ["serve", "--keys", keys, "--store", store];
    if (shares) this.args.push("--shares", shares);
    if (lazy) this.args.push("--lazy-server-key");
    this.name = name;
    this.pending = new Map();
    this.next = 1;
  }

  async start() {
    this.proc = spawn(engineBinary(), this.args, { stdio: ["pipe", "pipe", "inherit"] });
    this.proc.on("exit", (code) => {
      for (const { reject } of this.pending.values()) reject(new Error(`${this.name} exited (${code})`));
      this.pending.clear();
    });
    const lines = readline.createInterface({ input: this.proc.stdout });
    const ready = new Promise((resolve, reject) => {
      this.proc.once("exit", (c) => reject(new Error(`${this.name} failed to start (${c})`)));
      lines.on("line", (line) => {
        const msg = JSON.parse(line);
        if (msg.ready) return resolve(msg);
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        msg.error ? p.reject(new Error(`${this.name}: ${msg.error}`)) : p.resolve(msg);
      });
    });
    return ready;
  }

  request(req) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ ...req, id }) + "\n");
    });
  }

  stop() {
    this.proc?.kill("SIGTERM");
  }
}

// ------------------------------------------------------------------ ML-DSA-87

export function mldsaKeys(seedHex) {
  const seed = hexToBytes(seedHex.startsWith("0x") ? seedHex : `0x${seedHex}`);
  if (seed.length !== 32) throw new Error("an ML-DSA-87 seed is 32 bytes");
  return mldsa87.keygen(seed);
}

/** Sign a 32-byte digest (how every Fhish attestation is signed); deterministic, like the chain expects. */
export function signDigest(secretKey, digest) {
  return bytesToHex(mldsa87.sign(secretKey, hexToBytes(digest)));
}

export function verifyDigest(publicKey, digest, signature) {
  return mldsa87.verify(typeof publicKey === "string" ? hexToBytes(publicKey) : publicKey, hexToBytes(digest), hexToBytes(signature));
}

/** Read a hex secret from a file that only its owner can read. Never logs the value. */
export function readSecret(file) {
  const st = fs.statSync(file);
  if ((st.mode & 0o077) !== 0) throw new Error(`${file} must be private (chmod 600)`);
  return fs.readFileSync(file, "utf8").trim();
}

export function writeSecret(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value, { mode: 0o600 });
}

// ------------------------------------------------------------------ Merkle (matches FhishSettlement / test Merkle)

export function leaf(seq, result, digest) {
  const inner = keccak256(encodeAbiParameters([{ type: "uint64" }, { type: "bytes32" }, { type: "bytes32" }], [BigInt(seq), result, digest]));
  return keccak256(concat([inner]));
}

const pair = (a, b) => (BigInt(a) < BigInt(b) ? keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }], [a, b])) : keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }], [b, a])));

export function merkleRoot(leaves) {
  let level = leaves;
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? pair(level[i], level[i + 1]) : level[i]);
    level = next;
  }
  return level[0];
}

export function merkleProof(leaves, index) {
  const proof = [];
  let level = leaves;
  while (level.length > 1) {
    if (index % 2 === 1) proof.push(level[index - 1]);
    else if (index + 1 < level.length) proof.push(level[index + 1]);
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? pair(level[i], level[i + 1]) : level[i]);
    level = next;
    index = Math.floor(index / 2);
  }
  return proof;
}

export function verifyProof(proof, root, node) {
  for (const p of proof) node = pair(node, p);
  return node === root;
}

// ------------------------------------------------------------------ contracts and chains

export function abi(name) {
  const file = path.join(CONTRACTS_OUT, `${name}.sol`, `${name}.json`);
  if (!fs.existsSync(file)) throw new Error(`${file} missing: run forge build in packages/contracts`);
  return JSON.parse(fs.readFileSync(file, "utf8")).abi;
}

export function artifact(name) {
  const file = path.join(CONTRACTS_OUT, `${name}.sol`, `${name}.json`);
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object };
}

export const NETWORKS = {
  local: { chainId: 98000, rpc: process.env.FHISH_RPC ?? "http://127.0.0.1:8645", name: "fhish-devchain", explorer: null },
  diana: { chainId: 9800, rpc: process.env.FHISH_RPC ?? "https://evm-testnet.qore.host", name: "qorechain-diana", explorer: "https://explore.qore.network" },
};

export function chainFor(network) {
  const n = NETWORKS[network];
  if (!n) throw new Error(`unknown network ${network}`);
  return defineChain({
    id: n.chainId,
    name: n.name,
    nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
    rpcUrls: { default: { http: [n.rpc] } },
  });
}

export function clients(network, privateKey) {
  const chain = chainFor(network);
  const transport = http(NETWORKS[network].rpc, { timeout: 60_000 });
  const pub = createPublicClient({ chain, transport, pollingInterval: 250, cacheTime: 0 });
  if (!privateKey) return { chain, pub };
  const account = privateKeyToAccount(privateKey);
  const wallet = createWalletClient({ chain, transport, account });
  return { chain, pub, wallet, account };
}

export function deploymentsFile(network) {
  return path.join(ROOT, "deployments", `${network}.json`);
}

export function loadDeployment(network) {
  const f = deploymentsFile(network);
  if (!fs.existsSync(f)) throw new Error(`no deployment for ${network}: run node packages/node/src/deploy.mjs --network ${network}`);
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

export const OPS = ["add", "sub", "le", "select", "max", "eq", "trivial", "input", "mulscalar"];

/** The engine request that recomputes an op, given a digest lookup for operand handles. */
export function engineRequestFor(op, digestOf) {
  if (op.op === "trivial") return { cmd: "trivial", ty: Number(BigInt(op.b)), value: BigInt(op.a).toString() };
  if (op.op === "mulscalar") return { cmd: "op", op: "mulscalar", a: raw(digestOf(op.a)), scalar: BigInt(op.b).toString() };
  const ins = (op.op === "select" ? [op.a, op.b, op.c] : [op.a, op.b]).map(digestOf);
  return { cmd: "op", op: op.op, a: raw(ins[0]), b: raw(ins[1]), ...(ins[2] ? { c: raw(ins[2]) } : {}) };
}

/** Operand handles whose ciphertexts an op reads. */
export function operandHandles(op) {
  if (op.op === "trivial" || op.op === "input") return [];
  if (op.op === "mulscalar") return [op.a];
  return op.op === "select" ? [op.a, op.b, op.c] : [op.a, op.b];
}

export const hx = (digest) => (digest.startsWith("0x") ? digest : `0x${digest}`);
export const raw = (digest) => digest.replace(/^0x/, "").toLowerCase();

export async function getLogsChunked(pub, { address, event, fromBlock, toBlock, args }, chunk = 5_000n) {
  const out = [];
  const end = toBlock ?? (await pub.getBlockNumber());
  for (let from = fromBlock; from <= end; from += chunk) {
    const to = from + chunk - 1n > end ? end : from + chunk - 1n;
    out.push(...(await pub.getLogs({ address, event, fromBlock: from, toBlock: to, args, strict: true })));
  }
  return out;
}

export function log(service, msg, extra = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), service, msg, ...extra }));
}

export async function readJsonBody(req, limit = 4 * 1024 * 1024) {
  let body = "";
  for await (const c of req) {
    body += c;
    if (body.length > limit) throw new Error("request too large");
  }
  return JSON.parse(body || "{}");
}

export function send(res, status, obj) {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" });
  res.end(JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
}

// ------------------------------------------------------------------ what the chain says (no trust in the coprocessor)

import { sha3_256 } from "@noble/hashes/sha3.js";

export const sha3hex = (bytes) => "0x" + Buffer.from(sha3_256(bytes)).toString("hex");

/** Every batch with its on-chain leaves and status, plus every FHE op, read from events and storage. */
export async function chainIndex(pub, dep) {
  const st = abi("FhishSettlement");
  const ex = abi("FhishExecutor");
  const ev = (a, n) => a.find((x) => x.type === "event" && x.name === n);
  const from = BigInt(dep.deployedAt);
  const [posted, leavesLogs, opLogs] = await Promise.all([
    getLogsChunked(pub, { address: dep.settlement, event: ev(st, "BatchPosted"), fromBlock: from }),
    getLogsChunked(pub, { address: dep.settlement, event: ev(st, "BatchLeaves"), fromBlock: from }),
    getLogsChunked(pub, { address: dep.executor, event: ev(ex, "FheOp"), fromBlock: from }),
  ]);
  const head = await pub.getBlockNumber();
  const batches = [];
  for (const p of posted) {
    const id = Number(p.args.batchId);
    const l = leavesLogs.find((x) => Number(x.args.batchId) === id);
    const b = await pub.readContract({ address: dep.settlement, abi: st, functionName: "batches", args: [BigInt(id)] });
    const status = ["None", "Pending", "Challenged", "Invalid"][b[6]];
    const leaves = l.args.results.map((r, i) => ({ seq: Number(p.args.fromSeq) + i, result: r, digest: l.args.digests[i] }));
    batches.push({
      id, fromSeq: Number(p.args.fromSeq), toSeq: Number(p.args.toSeq), root: p.args.resultsRoot, finalAt: Number(p.args.finalAt),
      status, final: status === "Pending" && head >= p.args.finalAt, leaves, tx: p.transactionHash, block: Number(p.blockNumber),
    });
  }
  const ops = opLogs.map((o) => ({
    seq: Number(o.args.seq), op: OPS[o.args.op], a: o.args.a, b: o.args.b, c: o.args.c, result: o.args.result,
    caller: o.args.caller, block: Number(o.blockNumber), tx: o.transactionHash,
  }));
  ops.sort((x, y) => x.seq - y.seq);
  return { batches, ops, head: Number(head) };
}

/** The live (not invalidated) batch claim for a handle, with its Merkle proof. */
export function claimFor(index, handle) {
  const op = index.ops.find((o) => o.result === handle);
  if (!op) return null;
  for (let i = index.batches.length - 1; i >= 0; i--) {
    const b = index.batches[i];
    if (b.status === "Invalid" || op.seq < b.fromSeq || op.seq > b.toSeq) continue;
    const k = op.seq - b.fromSeq;
    const leaves = b.leaves.map((l) => leaf(l.seq, l.result, l.digest));
    return { op, batch: b, digest: b.leaves[k].digest, proof: merkleProof(leaves, k) };
  }
  return { op, batch: null };
}

/** Download a ciphertext from a store URL and accept it only if its sha3-256 matches. */
export async function fetchCiphertext(baseUrl, digest, storeDir) {
  const f = path.join(storeDir, `${raw(digest)}.ct`);
  if (fs.existsSync(f)) return f;
  const r = await fetch(`${baseUrl}/ct/${raw(digest)}`);
  if (!r.ok) throw new Error(`ciphertext ${digest} unavailable (${r.status})`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (sha3hex(bytes) !== hx(raw(digest))) throw new Error(`ciphertext ${digest} does not match its digest`);
  fs.mkdirSync(storeDir, { recursive: true });
  fs.writeFileSync(f + ".tmp", bytes);
  fs.renameSync(f + ".tmp", f);
  return f;
}

/** Combine partial decryptions in JS (user side): b_k - sum_j p_jk mod 2^64, decode, recompose. */
export function combinePartials({ bodies, encoding, ty }, partialsByShare) {
  const M = 1n << 64n;
  const msg = BigInt(encoding.message_modulus);
  const carry = BigInt(encoding.carry_modulus);
  const delta = (1n << 63n) / (msg * carry);
  const full = 2n * msg * carry;
  const bits = BigInt(msg.toString(2).length - 1);
  let value = 0n;
  bodies.forEach((b, k) => {
    let plain = BigInt(b);
    for (const j of [0, 1, 2]) plain = (plain - BigInt(partialsByShare[j][k]) + M) % M;
    let q = plain / delta + ((plain % delta) >= delta / 2n + (delta % 2n) ? 1n : 0n);
    const m = (q % full) % msg;
    if (BigInt(k) * bits < 64n) value |= m << (BigInt(k) * bits);
  });
  value &= M - 1n;
  return ty === 0 ? value & 1n : value;
}
