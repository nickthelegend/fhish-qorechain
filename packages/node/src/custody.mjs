// The caller owns one node's directory. The native engine takes the opened bytes on a private pipe.
import fs from "node:fs";
import path from "node:path";
import { open, sealKeysFromSeed } from "@qorechain/qoreseal";
import { readSecret } from "./lib.mjs";
import { SEAL_CHAIN } from "./shared.mjs";

export function nodeSealKeys(dir) {
  const seed = Buffer.from(readSecret(path.join(dir, "kem.seed")), "hex");
  try { return sealKeysFromSeed(seed); }
  finally { seed.fill(0); }
}

export function openNodeShares(network, index, dir, keys = nodeSealKeys(dir)) {
  return open({
    chainId: SEAL_CHAIN[network], purpose: "fhish-key-shares", keys,
    envelope: fs.readFileSync(path.join(dir, "shares.sealed")),
    aad: new TextEncoder().encode(`node${index}`),
  });
}
