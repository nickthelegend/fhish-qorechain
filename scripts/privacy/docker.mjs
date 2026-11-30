// MIT · Copyright (c) 2026 Nivesh Gajengi
// The container receives a tar stream containing only the public evaluation key and one ciphertext.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { read, ROOT } from "./common.mjs";

export async function dockerEvaluator() {
  const lock = path.resolve(ROOT, "../../.locks/heavy/pid");
  assert.equal(
    fs.readFileSync(lock, "utf8").trim(),
    String(process.ppid),
    "Run the evaluator through locked.sh",
  );
  const src = path.join(ROOT, ".data/diana");
  const input = read(path.join(ROOT, "docs/proof/diana-e2e.json")).steps.find((x) => x.step === "Pay").bob
    .digest.slice(2);
  assert.match(input, /^[a-f0-9]{64}$/);
  const tag = "fhish-relayer:local";
  let daemon = [], started = false;
  const ready = () =>
    spawnSync("docker", [...daemon, "info", "--format", "{{.ServerVersion}}"], {
      timeout: 10000,
      stdio: "ignore",
    }).status === 0;
  try {
    if (!ready() && fs.existsSync(path.join(os.homedir(), ".colima/_lima/colima/disk"))) {
      daemon = ["--host", "unix://" + path.join(os.homedir(), ".colima/default/docker.sock")];
      if (!ready()) {
        execFileSync("colima", ["start", "--activate=false"], { timeout: 160000, stdio: "pipe" });
        started = true;
      }
    }
    const image = execFileSync("docker", [...daemon, "image", "inspect", "--format", "{{.Id}}", tag], {
      encoding: "utf8",
      timeout: 20000,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    const rows = [{ cmd: "op", op: "add", a: input, b: input }, { cmd: "partial", digest: input }, {
      cmd: "decrypt_ck",
      digest: input,
    }].map((x, i) => JSON.stringify({ ...x, id: i + 1 }));
    const run = spawn("docker", [
      ...daemon,
      "run",
      "--pull=never",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--tmpfs",
      "/work:size=384m",
      "-i",
      image,
      "sh",
      "-ec",
      'cd /work; tar -xf -; printf "%s\\n" "$@" | fhish-engine serve --keys /work --store /work',
      "audit",
      ...rows,
    ], { timeout: 120000 });
    const tar = spawn("tar", [
      "-cf",
      "-",
      "-C",
      path.join(src, "keys/tfhe"),
      "server_key.bin",
      "-C",
      path.join(src, "coprocessor/ct"),
      input + ".ct",
    ], { timeout: 120000 });
    const done = Promise.all([once(run, "close"), once(tar, "close")]);
    const out = [], err = [];
    run.stdout.on("data", (b) => out.push(b));
    run.stderr.on("data", (b) => err.push(b));
    tar.stderr.on("data", (b) => err.push(b));
    run.stdin.on("error", () => {});
    tar.stdout.pipe(run.stdin);
    const [[rc], [tc]] = await done;
    if (rc || tc) throw Error("Docker evaluator failed: " + Buffer.concat(err).toString().slice(-350));
    const [readyRow, add, partial, decrypt] = Buffer.concat(out).toString().trim().split("\n").map((line) =>
      JSON.parse(line)
    );
    assert.ok(readyRow.ready);
    assert.match(add.digest, /^[0-9a-f]{64}$/);
    assert.match(partial.error, /no key shares/);
    assert.match(decrypt.error, /no client key/);
    return {
      image,
      input,
      addDigest: add.digest,
      partialRefusal: partial.error,
      directDecryptionRefusal: decrypt.error,
      tmpfsInputs: ["server_key.bin", "one known ciphertext"],
      network: "none",
      rootFilesystem: "read-only",
      pulled: false,
    };
  } finally {
    if (started) execFileSync("colima", ["stop"], { timeout: 120000, stdio: "pipe" });
  }
}
