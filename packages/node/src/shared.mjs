// Browser-safe pieces shared by the services and the dashboard (no Node built-ins).
import { concat, encodeAbiParameters, keccak256 } from "viem";

export const OPS = ["add", "sub", "le", "select", "max", "eq", "trivial", "input", "mulscalar"];

export function leaf(seq, result, digest) {
  const inner = keccak256(encodeAbiParameters([{ type: "uint64" }, { type: "bytes32" }, { type: "bytes32" }], [BigInt(seq), result, digest]));
  return keccak256(concat([inner]));
}

const enc2 = (a, b) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }], [a, b]));
export const pair = (a, b) => (BigInt(a) < BigInt(b) ? enc2(a, b) : enc2(b, a));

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

/** User-side threshold combine: b_k - sum_j p_jk (mod 2^64), decode with delta, recompose the radix blocks. */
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
    const q = plain / delta + ((plain % delta) >= delta / 2n + (delta % 2n) ? 1n : 0n);
    const m = (q % full) % msg;
    if (BigInt(k) * bits < 64n) value |= m << (BigInt(k) * bits);
  });
  value &= M - 1n;
  return ty === 0 ? value & 1n : value;
}

export const SEAL_CHAIN = { local: "fhish-devchain", diana: "qorechain-diana" };
export const CHAIN_ID = { local: 98000, diana: 9800 };
