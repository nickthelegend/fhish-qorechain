// The signed frame is a fixed-order JSON array of ASCII strings and integers.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {keccak256} from "viem";
import {inputProofDomain} from "./shared.mjs";
import {verifyDigest} from "./lib.mjs";

export {keccak256 as signerHash};
export const genesis = "0x" + "00".repeat(32);
export const sha256 = bytes => "0x" + createHash("sha256").update(bytes).digest("hex");
export function recordDigest(row) {
  return sha256(JSON.stringify(["fhish/proof-checked/v1", row.sequence, row.previous, row.checkedAt,
    row.chainId, row.executor, row.scheme, row.keyHash, row.crsHash, row.user, row.app, row.ty,
    row.metadata, row.proofSha256, row.verdict]));
}

export function verifyRecord(row, previous, sequence, deployment, publicKey) {
  if (row.sequence !== sequence || row.previous !== previous || row.chainId !== deployment.chainId ||
      row.executor !== deployment.executor || row.scheme !== deployment.inputProofScheme ||
      row.keyHash !== deployment.inputKeyHash || row.crsHash !== deployment.inputCrsHash ||
      ![0,5].includes(row.ty) || !["accepted","rejected"].includes(row.verdict) ||
      inputProofDomain(row) !== row.metadata || recordDigest(row) !== row.digest ||
      !verifyDigest(publicKey, row.digest, row.signature)) throw Error("Invalid signed proof record " + sequence);
}

export function checkPins(dir, dep) {
  for (const [file, hash] of [["public_key.bin",dep.inputKeyHash], ["crs.bin",dep.inputCrsHash]]) {
    if (keccak256(fs.readFileSync(path.join(dir,file))) !== hash) throw Error("Wrong public material: " + file);
  }
}

// The published v1 verifier reports malformed/invalid proofs on stderr. Never turn
// an I/O error, timeout, missing binary, panic or signal into a signed rejection.
export function checkProof(binary, dir, list, ty, metadata) {
  const run = spawnSync(binary, ["check-input-proof","--public-key",path.join(dir,"public_key.bin"),
    "--crs",path.join(dir,"crs.bin"),"--list",list,"--ty",String(ty),"--metadata",metadata],
    {encoding:"utf8", timeout:30000, maxBuffer:8192, env:{...process.env,RAYON_NUM_THREADS:"1"}});
  if (run.status === 0 && run.stdout.trim() === "Verified compact-PKE input proof") return "accepted";
  if (run.status === 1 && /^Error: (invalid compact-PKE proof$|invalid proven input:|expected one proven value$|wrong proven input type$)/m.test(run.stderr)) return "rejected";
  throw Error("Public input verifier unavailable or incompatible");
}
