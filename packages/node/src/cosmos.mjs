// MIT · Copyright (c) 2026 Nivesh Gajengi
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { mldsa87 } from "@qorechain/pqc";
import { Engine, mldsaKeys, readSecret } from "./lib.mjs";
import { connectNative } from "../../../cosmos/transport.mjs";
import { loadAccount } from "../../../cosmos/wallet.mjs";

export function frame(...fields) {
  const sha = createHash("sha256");
  for (const field of fields) {
    const bytes = Buffer.from(field);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    sha.update(size).update(bytes);
  }
  return sha.digest();
}
const digestBytes = (hex) => {
  if (!/^[a-f\d]{64}$/.test(hex))
    throw new Error("invalid ciphertext or key set digest");
  return Buffer.from(hex, "hex");
};
const u64 = (number) => {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(number));
  return buf;
};
const signature = (secret, body) =>
  Buffer.from(mldsa87.sign(secret, body)).toString("base64");

export function revealMessage({
  chainId,
  oracle,
  source,
  keySet,
  handle,
  digest,
  value,
}) {
  return frame(
    "fhish.native/reveal/v1",
    chainId,
    oracle,
    source,
    digestBytes(keySet),
    u64(handle),
    digestBytes(digest),
    u64(value),
  );
}

export function cosmosAdapter({
  chain,
  chainId,
  source,
  settlement,
  keySet,
  attester,
  engine,
}) {
  const result = (handle) =>
    chain.query(settlement, { result: { source, handle } });
  async function validate() {
    const [app, cfg] = await Promise.all([
      chain.query(source, { token_config: {} }),
      chain.query(settlement, { settlement_config: {} }),
    ]);
    if (
      app.settlement !== settlement ||
      cfg.key_set !== keySet ||
      app.key_set !== keySet ||
      cfg.signer !== Buffer.from(attester.publicKey).toString("base64")
    )
      throw new Error("Native deployment/key set mismatch");
  }
  async function attest(owner, list) {
    const { digest } = await engine.request({ cmd: "input", ty: 5, list });
    const body = frame(
      "fhish.native/input/u64/v1",
      chainId,
      source,
      owner,
      digestBytes(keySet),
      digestBytes(digest),
    );
    return { digest, signature: signature(attester.secretKey, body) };
  }
  async function evaluate(operation, local) {
    const [[op, args]] = Object.entries(operation);
    if (op === "input") {
      digestBytes(args.digest);
      if (!(await engine.request({ cmd: "has", digest: args.digest })).has)
        throw new Error("attested input missing from ciphertext store");
      return args.digest;
    }
    if (op === "trivial")
      return (await engine.request({ cmd: "trivial", ...args })).digest;
    if (!["add", "sub", "max", "le", "select"].includes(op))
      throw new Error("unknown native operation");
    const [a, b, c] = await Promise.all(
      args.map((handle) => local.get(handle) ?? result(handle)),
    );
    return (await engine.request({ cmd: "op", op, a, b, c })).digest;
  }
  // A committed settlement cursor plus the immutable source journal provide replay after
  // a lost WebSocket, process restart, concurrent relayer or ambiguous broadcast response.
  async function flush() {
    const last = BigInt(await chain.query(settlement, { settled: { source } }));
    const head = BigInt(await chain.query(source, { head: {} }));
    const first = last + 1n;
    if (first > head) return null;
    const local = new Map();
    for (let n = first; n <= head && local.size < 32; n++) {
      const handle = String(n);
      const operation = await chain.query(source, { operation: { handle } });
      local.set(handle, await evaluate(operation, local));
    }
    const digests = [...local.values()];
    const body = frame(
      "fhish.native/batch/v1",
      chainId,
      settlement,
      source,
      digestBytes(keySet),
      u64(first),
      Buffer.concat(digests.map(digestBytes)),
    );
    return chain.execute(settlement, {
      post_batch: {
        source,
        first: String(first),
        digests,
        signature: signature(attester.secretKey, body),
      },
    });
  }
  return { validate, attest, flush };
}

async function main() {
  const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const { keys, store, attestationSeed, source } = config;
  const account = await loadAccount(config);
  const chain = await connectNative({ ...config, account });
  const engine = new Engine({ keys, store, name: "cosmos" });
  const controller = new AbortController();
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => controller.abort());
  let cancel, wake;
  const notify = () => wake?.();
  try {
    await engine.start();
    const keySet = JSON.parse(
      fs.readFileSync(path.join(keys, "key_set.json")),
    ).key_set_id;
    const adapter = cosmosAdapter({
      ...config,
      keySet,
      chain,
      engine,
      attester: mldsaKeys(readSecret(attestationSeed)),
    });
    await adapter.validate();
    if (process.argv[3] === "attest") {
      // Read the compact ciphertext through stdin. Only the owner-bound attestation leaves stdout.
      const list = fs.readFileSync(0, "utf8").trim();
      console.log(JSON.stringify(await adapter.attest(process.argv[4], list)));
      return;
    }
    while (!controller.signal.aborted) {
      if (!cancel) {
        try {
          cancel = await chain.subscribe(source, notify, () => {
            cancel?.();
            cancel = undefined;
            notify();
          });
        } catch (err) {
          console.error("CometBFT subscription:", err.message);
        }
      }
      try {
        const receipt = await adapter.flush();
        if (receipt) {
          console.log(
            JSON.stringify({
              batch: receipt.transactionHash,
              gas: String(receipt.gasUsed),
            }),
          );
          continue;
        }
      } catch (err) {
        console.error("Settlement:", err.shortMessage ?? err.message);
      }
      // Timed catch-up also recovers events arriving between flush and sleep.
      const timer = new AbortController();
      await Promise.race([
        new Promise((resolve) => {
          wake = resolve;
        }),
        delay(5000, null, { signal: timer.signal }).catch(() => {}),
      ]);
      wake = undefined;
      timer.abort();
    }
  } finally {
    cancel?.();
    engine.stop();
    chain.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error.shortMessage ?? error.message);
    process.exitCode = 1;
  });
}
