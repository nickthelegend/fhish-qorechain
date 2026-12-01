// Short-lived sealing process. Only public recipient keys are passed into the ceremony.
import fs from "node:fs";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { hexToBytes } from "viem";
import { seal } from "@qorechain/qoreseal";
import { engineBinary } from "./lib.mjs";
import { SEAL_CHAIN } from "./shared.mjs";

const [network, dir] = process.argv.slice(2);
const recipients = JSON.parse(fs.readFileSync(0, "utf8"));
const engine = engineBinary();
if (execFileSync(engine, ["custody-version"], {encoding: "utf8"}).trim() !== "1") throw Error("Rebuild the Fhish engine for pipe-only custody");
const run = spawnSync(engine, ["keygen", "--out", path.join(dir, "tfhe"), "--share-pipes"], {
  stdio: ["ignore", "pipe", "inherit", "pipe", "pipe", "pipe"], maxBuffer: 2 ** 20,
});
try {
  if (run.status !== 0) throw Error("TFHE dealer failed");
  for (const [index, recipient] of recipients.entries()) {
    const plaintext = run.output[3 + index];
    if (!plaintext?.length) throw Error("Missing private dealer pipe");
    const envelope = seal({
      chainId: SEAL_CHAIN[network], purpose: "fhish-key-shares",
      recipients: [{ mlkemPublicKey: hexToBytes(recipient.mlkem), x25519PublicKey: hexToBytes(recipient.x25519) }],
      plaintext, aad: new TextEncoder().encode(`node${index}`),
    });
    fs.writeFileSync(path.join(dir, `node${index}`, "shares.sealed"), envelope, { mode: 0o600, flag: "wx" });
    plaintext.fill(0);
  }
} finally {
  for (const buffer of run.output?.slice(3) ?? []) buffer?.fill(0);
}
