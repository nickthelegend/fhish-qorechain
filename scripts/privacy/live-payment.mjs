// MIT · Copyright (c) 2026 Nivesh Gajengi
// Sends one zero-native-value self-transfer from the funded Diana test account. Reuse the checkpoint to resume.
import fs from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { abi, clients, NETWORKS, sha3hex } from "../../packages/node/src/lib.mjs";
import { inputEncryptor, fetchPublicKey, submitInput } from "../../packages/node/src/client.mjs";
import { events } from "../../packages/node/src/usecases/index.mjs";
import { json, markers, read, rpcCall, viem, wasm } from "./common.mjs";
import { scanner } from "./scan.mjs";

const file = process.argv[2];
assert.ok(file, "Provide the checkpoint file for this run");
const dep = read("deployments/diana.json"), s = scanner();
const gateway = process.env.FHISH_PRIVACY_DIANA_RELAYER ?? "http://127.0.0.1:8820";
const keys = accountKeys("diana"), { pub, wallet, account } = clients("diana", keys.bob);
assert.equal(await pub.getChainId(), dep.chainId);
assert.equal(account.address.toLowerCase(), dep.roles.bob.toLowerCase());
const record = fs.existsSync(file)
  ? read(file)
  : { network: "diana", executor: dep.executor, app: dep.token, actor: account.address };
assert.equal(record.executor, dep.executor);
assert.equal(record.actor, account.address);
const save = () => {
  fs.writeFileSync(file + ".tmp", json(record) + "\n");
  fs.renameSync(file + ".tmp", file);
};
const call = (address, name, fn, args = [], blockNumber) =>
  pub.readContract({ address, abi: abi(name), functionName: fn, args, blockNumber });
const original = globalThis.fetch;
const status = async () => {
  const r = await fetch(gateway + "/status", { signal: AbortSignal.timeout(2500) });
  assert.ok(r.ok);
  return r.json();
};
async function waitFor(what, fn) {
  const until = Date.now() + 600_000;
  do {
    const r = await fn();
    if (r) return r;
    await delay(2500);
  } while (Date.now() < until);
  throw Error("Timed out waiting for " + what);
}
try {
  const health = await status().catch(() => null);
  assert.ok(health, "Diana operator gateway is offline");
  assert.equal(health.executor.toLowerCase(), dep.executor.toLowerCase());
  assert.equal(health.mldsaKeyHash, dep.coprocessorKeyHash);
  assert.equal(health.corruptMode, false);
  globalThis.fetch = async (url, init) => {
    const r = await original(url, init);
    if (String(url).startsWith(gateway + "/")) {
      const endpoint = new URL(url).pathname.split("/")[1];
      s.scan("operator HTTP request", endpoint, [String(url), init?.headers ?? {}, init?.body ?? ""]);
      s.scan("operator HTTP response", endpoint, Buffer.from(await r.clone().arrayBuffer()));
    }
    return r;
  };
  if (!record.tx) {
    const role = read("deployments/diana-accounts.json").user_bob;
    const w = await fetch("https://api-testnet.qore.host/qorechain/pqc/v1/evm_window/" + role.qor1).then(
      (r) => r.json(),
    );
    assert.ok(w.live && Number(w.remaining_txs) > 0 && w.allowed_targets.includes(dep.token.toLowerCase()));
    const nonce = await pub.getTransactionCount({ address: account.address, blockTag: "latest" });
    assert.equal(nonce, await pub.getTransactionCount({ address: account.address, blockTag: "pending" }));
    const pk = await fetchPublicKey(gateway);
    assert.ok(Buffer.from(pk).equals(fs.readFileSync(".data/diana/keys/tfhe/public_key.bin")));
    const encrypt = await inputEncryptor(wasm, gateway, dep);
    const input = await submitInput(gateway, {
      list: await encrypt(5, markers.payment, account.address, dep.token),
      ty: 5,
      user: account.address,
      app: dep.token,
    });
    const opts = {
      address: dep.token,
      abi: abi("ConfidentialQOR"),
      functionName: "confidentialTransfer",
      args: [account.address, input.handle, input.proof],
      account,
      nonce,
    };
    const gasPrice = await pub.getGasPrice();
    assert.ok(gasPrice <= 150000000000n);
    const gas = (await pub.estimateContractGas({ ...opts, gasPrice })) * 115n / 100n + 5000n;
    assert.ok(gas < 30000000n);
    record.externalHandle = input.handle;
    record.inputDigest = input.ctDigest;
    record.inputScan = structuredClone(s.result());
    const signed = await account.signTransaction({
      chainId: dep.chainId,
      nonce,
      gas,
      gasPrice,
      to: dep.token,
      value: 0n,
      type: "legacy",
      data: viem.encodeFunctionData(opts),
    });
    record.tx = viem.keccak256(signed);
    // Reserve this checkpoint before broadcast. Concurrent runs cannot submit different payments.
    fs.writeFileSync(file, json(record) + "\n", { flag: "wx", mode: 0o600 });
    assert.equal(await wallet.sendRawTransaction({ serializedTransaction: signed }), record.tx);
  }
  const receipt = await pub.waitForTransactionReceipt({ hash: record.tx });
  assert.equal(receipt.status, "success");
  const movement = events(receipt, "ConfidentialQOR", dep.token, "ConfidentialTransfer")[0];
  for (const addr of [movement.from, movement.to]) {
    assert.equal(addr.toLowerCase(), account.address.toLowerCase());
  }
  const ops = events(receipt, "FhishExecutor", dep.executor, "FheOp");
  assert.ok(ops.some((o) => o.c === record.externalHandle && o.a === record.inputDigest));
  const stored = await call(
    dep.token,
    "ConfidentialQOR",
    "balanceOf",
    [account.address],
    receipt.blockNumber,
  );
  assert.equal(stored, movement.toBalance);
  const slot = viem.keccak256(
    viem.encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [account.address, 0n]),
  );
  const word = await pub.getStorageAt({ address: dep.token, slot, blockNumber: receipt.blockNumber });
  assert.equal(word, stored);
  s.scan("balance storage", slot, word);
  record.block = Number(receipt.blockNumber);
  record.outputHandle = stored;
  record.balanceSlot = slot;
  save();
  const rows = await Promise.all(ops.map(async (o) => {
    const claim = await waitFor("posted " + o.seq, async () => {
      const v = await fetch(gateway + "/handle/" + o.result).then((r) => r.json());
      return v.postedDigest && v;
    });
    const bytes = new Uint8Array(
      await fetch(gateway + "/ct/" + claim.postedDigest).then((r) => r.arrayBuffer()),
    );
    assert.equal(sha3hex(bytes), claim.postedDigest);
    assert.equal(bytes[0], Number((BigInt(o.result) >> 8n) & 255n));
    const ty = bytes[0] === 0 ? wasm.FheBool : wasm.FheUint64;
    const ct = ty.safe_deserialize(bytes.subarray(1), 1n << 30n);
    ct.free();
    return {
      seq: String(o.seq),
      handle: o.result,
      digest: claim.postedDigest,
      batch: claim.batchId,
      proof: claim.proof,
    };
  }));
  await waitFor(
    "batch finality",
    async () => call(dep.settlement, "FhishSettlement", "isFinal", [BigInt(rows.at(-1).batch)]),
  );
  const block = await pub.getBlockNumber();
  for (const row of rows) {
    assert.ok(
      await call(dep.settlement, "FhishSettlement", "verifyResult", [
        BigInt(row.batch),
        BigInt(row.seq),
        row.handle,
        row.digest,
        row.proof,
      ], block),
    );
  }
  record.finalBlock = Number(block);
  record.finalResults = rows;
  const batchEvent = abi("FhishSettlement").find((e) => e.name === "BatchPosted");
  record.batchTransactions = (await pub.getLogs({
    address: dep.settlement,
    event: batchEvent,
    fromBlock: receipt.blockNumber,
    toBlock: block,
  })).filter((e) => rows.some((r) => r.batch === Number(e.args.batchId))).map((e) => e.transactionHash);
  assert.ok(record.batchTransactions.length);
  for (const hash of [record.tx, ...record.batchTransactions]) {
    const tx = await rpcCall(NETWORKS.diana.rpc, "eth_getTransactionByHash", hash);
    const rc = await rpcCall(NETWORKS.diana.rpc, "eth_getTransactionReceipt", hash);
    s.scan("mined calldata", hash, Buffer.from(tx.input.slice(2), "hex"));
    s.scan("transaction", hash, tx);
    s.scan("receipt", hash, rc);
    for (const l of rc.logs) {
      s.scan("event bytes", hash, Buffer.from(l.data.slice(2), "hex"));
      for (const t of l.topics) s.scan("topic bytes", hash, Buffer.from(t.slice(2), "hex"));
    }
  }
  record.scan = s.result();
  record.finishedAt = new Date().toISOString();
  save();
  console.log("Verified final live self-transfer", record.tx);
} finally {
  globalThis.fetch = original;
}
