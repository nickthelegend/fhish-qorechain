// Starts the actual QoreChain release with a new private genesis and a fresh signing account.
// FHISH_NATIVE_TEST_TMP must be visible to qorechaind if running it in a guest VM.
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { mldsa87 } from "@qorechain/pqc";
import {
  EthNativeSigner,
  HYBRID_SIG_TYPE_URL,
  buildRegisterPqcKeyMsg,
  hybridSignBytes,
  pqcVerify,
  qorechainTypes,
  resolveSignBytesVersion,
  signProofOfPossession,
  unifiedAccountFromSeed,
} from "@qorechain/sdk";
import { StargateClient } from "@cosmjs/stargate";
import { TxBody, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { connectNative } from "../transport.mjs";
import { startEngines } from "../../packages/node/test/production/engine-fixture.mjs";
import { ROOT } from "../../packages/node/src/lib.mjs";
import { encrypt } from "../../packages/node/src/client.mjs";
import { withdrawalMember } from "../committee.mjs";
import { cosmosAdapter } from "../../packages/node/src/cosmos.mjs";

const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const chainId = "qorechain-devnet";
const rpc = "http://127.0.0.1:27657";
const rest = "http://127.0.0.1:14317";
const account = unifiedAccountFromSeed(randomBytes(32), {
  pqcSecret: randomBytes(32),
});
const bob = unifiedAccountFromSeed(randomBytes(32), {
  pqcSecret: randomBytes(32),
}).cosmos;
const temp = fs.mkdtempSync(
  path.join(process.env.FHISH_NATIVE_TEST_TMP ?? os.tmpdir(), "fhish-qore-"),
);
const dir = path.join(temp, "home");
const log = fs.openSync(path.join(temp, "node.log"), "w", 0o600);
const node = spawn(
  fileURLToPath(new URL("localnet.sh", import.meta.url)),
  [dir, account.cosmos],
  { stdio: ["ignore", log, log] },
);
const evidence = {
  chainId,
  runtime: "QoreChain private genesis",
  transactions: [],
};
let chain, transport, fleet, unsubscribe;
let exited = false;
const stopped = new Promise((resolve) => {
  node.once("close", () => {
    exited = true;
    resolve();
  });
});
const record = (name, tx) => {
  evidence.transactions.push({
    name,
    hash: tx.transactionHash,
    height: tx.height,
    gas: String(tx.gasUsed),
  });
  console.log(name, tx.transactionHash, String(tx.gasUsed));
};
async function wait(what, fn, ms = 100000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (exited)
      throw new Error(
        "Local validator exited. See " + path.join(temp, "node.log"),
      );
    const found = await fn();
    if (found) return found;
    await delay(350);
  }
  throw new Error("Timed out waiting for " + what);
}
try {
  await wait("validator", async () => {
    try {
      return (
        Number(
          (await (await fetch(rpc + "/status")).json()).result.sync_info
            .latest_block_height,
        ) > 1
      );
    } catch {
      return false;
    }
  });
  transport = await StargateClient.connect(rpc);
  const rawAccount = await (
    await fetch(rest + "/cosmos/auth/v1beta1/accounts/" + account.cosmos)
  ).json();
  const base = rawAccount.account.base_account ?? rawAccount.account;
  const register = buildRegisterPqcKeyMsg(account.cosmos, {
    pqcKeypair: account.pqc,
    ecdsaPubkey: Buffer.from(account.publicKey.slice(2), "hex"),
    proofOfPossession: signProofOfPossession({
      chainId,
      account: account.cosmos,
      keypair: account.pqc,
    }),
  });
  record(
    "register",
    await new EthNativeSigner(account, {
      signMode: "classical",
    }).signAndBroadcast(transport, {
      chainId,
      messages: [register],
      accountNumber: BigInt(base.account_number),
      sequence: BigInt(base.sequence),
      fee: { amount: [{ denom: "uqor", amount: "120000" }], gas: "800000" },
    }),
  );
  chain = await connectNative({ rpc, rest, chainId, account });
  const sender = account.cosmos;
  const wasm = fs.readFileSync(
    new URL("../artifacts/fhish_native.wasm", import.meta.url),
  );
  evidence.sha256 = createHash("sha256").update(wasm).digest("hex");
  const store = await chain.transact([
    {
      typeUrl: "/cosmwasm.wasm.v1.MsgStoreCode",
      value: { sender, wasmByteCode: gzipSync(wasm) },
    },
  ]);
  record("store", store);
  const attr = (tx, key) =>
    tx.events.flatMap((e) => e.attributes).find((a) => a.key === key)?.value;
  const codeId = BigInt(attr(store, "code_id"));
  async function instantiate(name, msg) {
    const tx = await chain.transact([
      {
        typeUrl: "/cosmwasm.wasm.v1.MsgInstantiateContract",
        value: {
          sender,
          codeId,
          label: "fhish-" + name,
          msg: Buffer.from(JSON.stringify(msg)),
          funds: [],
        },
      },
    ]);
    record(name, tx);
    return attr(tx, "_contract_address");
  }
  const attester = mldsa87.keygen();
  const members = Array.from({ length: 3 }, () => mldsa87.keygen());
  const keySet = JSON.parse(
    fs.readFileSync(path.join(ROOT, ".data/local/keys/tfhe/key_set.json")),
  ).key_set_id;
  const settlement = await instantiate("settlement", {
    settlement: { signer: b64(attester.publicKey), key_set: keySet },
  });
  const oracle = await instantiate("oracle", {
    oracle: { settlement, members: members.map((k) => b64(k.publicKey)) },
  });
  const source = await instantiate("token", {
    token: { oracle, denom: "uqor" },
  });
  fleet = await startEngines();
  const adapter = cosmosAdapter({
    chain,
    chainId,
    source,
    settlement,
    keySet,
    attester,
    engine: fleet.evaluator,
  });
  await adapter.validate();
  let events = 0;
  unsubscribe = await chain.subscribe(
    source,
    () => {
      events++;
    },
    (e) => console.error(e.message),
  );
  record(
    "wrap",
    await chain.execute(source, { wrap: {} }, [
      { denom: "uqor", amount: "5000000" },
    ]),
  );
  await wait("committed operation over WebSocket", () => events > 0);
  record("batch-wrap", await adapter.flush());
  const list = process.env.FHISH_NATIVE_LIST
    ? fs.readFileSync(process.env.FHISH_NATIVE_LIST, "utf8").trim()
    : encrypt("local", 5, 1500000);
  evidence.compactInputSha256 = createHash("sha256")
    .update(Buffer.from(list.replace(/^0x/, ""), "hex"))
    .digest("hex");
  const input = await adapter.attest(sender, list);
  record(
    "payment",
    await chain.execute(source, { transfer: { recipient: bob, input } }),
  );
  const paymentBatch = await adapter.flush();
  record("batch-payment", paymentBatch);
  const committed = await transport.getTx(paymentBatch.transactionHash);
  const raw = TxRaw.decode(committed.tx);
  const body = TxBody.decode(raw.bodyBytes);
  assert.equal(raw.signatures.length, 1);
  assert.equal(raw.signatures[0].length, 64);
  assert.equal(body.extensionOptions.length, 1);
  assert.equal(body.extensionOptions[0].typeUrl, HYBRID_SIG_TYPE_URL);
  const extension = qorechainTypes.pqcHybrid.PQCHybridSignature.decode(
    body.extensionOptions[0].value,
  );
  const unsignedBody = TxBody.encode({ ...body, extensionOptions: [] }).finish();
  const version = await resolveSignBytesVersion({ chainId, rest });
  assert.ok(
    pqcVerify(
      account.pqc.publicKey,
      hybridSignBytes(version, chainId, unsignedBody, raw.authInfoBytes),
      extension.pqcSignature,
    ),
  );
  evidence.batchEnvelope = {
    hash: paymentBatch.transactionHash,
    classicalSignatureBytes: raw.signatures[0].length,
    pqcSignatureBytes: extension.pqcSignature.length,
    signBytesVersion: version,
  };
  async function balance(account) {
    const handle = await chain.query(source, { balance: { account } });
    const digest = await chain.query(settlement, {
      result: { source, handle },
    });
    return String(await fleet.open(digest));
  }
  evidence.balances = [await balance(sender), await balance(bob)];
  assert.deepEqual(evidence.balances, ["3500000", "1500000"]);
  const burn = await chain.execute(source, {
    unwrap: {
      input: await adapter.attest(sender, encrypt("local", 5, 1000000)),
    },
  });
  record("unwrap", burn);
  const handle = attr(burn, "withdrawal");
  record("batch-unwrap", await adapter.flush());
  const digest = await chain.query(settlement, { result: { source, handle } });
  const value = String(await fleet.open(digest));
  const workers = await Promise.all(
    [0, 1].map(async (index) =>
      withdrawalMember({
        chain,
        chainId,
        source,
        oracle,
        settlement,
        keySet,
        index,
        keys: members[index],
        engine: await fleet.spawnEngine({
          lazy: true,
          shares: path.join(ROOT, `.data/local/keys/node${index}/shares.json`),
        }),
      }),
    ),
  );
  for (const index of [0, 1]) {
    const vote = await workers[index].vote(handle, workers[1 - index].partial);
    record("withdrawal-vote-" + index, await chain.execute(oracle, vote));
  }
  assert.equal(
    (await chain.query(oracle, { receipt: { source, handle } })).paid,
    "1000000",
  );
  const reserve = await transport.getBalance(source, "uqor");
  assert.equal(reserve.amount, "4000000");
  Object.assign(evidence, {
    source,
    settlement,
    oracle,
    keySet,
    observedEvents: events,
    withdrawal: value,
    reserve: reserve.amount,
  });
  if (process.env.FHISH_NATIVE_QORE_PROOF)
    fs.writeFileSync(
      process.env.FHISH_NATIVE_QORE_PROOF,
      JSON.stringify(evidence, null, 2) + "\n",
    );
  console.log("QoreChain balances", ...evidence.balances, "withdrawal", value);
} finally {
  unsubscribe?.();
  chain?.close();
  transport?.disconnect();
  await fleet?.close();
  if (!exited) node.kill("SIGTERM");
  await stopped;
  fs.closeSync(log);
  if (!process.env.FHISH_NATIVE_TEST_TMP)
    fs.rmSync(temp, { recursive: true, force: true });
}
