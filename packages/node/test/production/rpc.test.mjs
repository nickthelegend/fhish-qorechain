// MIT · Copyright (c) 2026 Nivesh Gajengi
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, parseAbi, parseEther } from "viem";
import { PQC_KEY_STATUS, startDevchain } from "../../../devchain/src/server.mjs";
import { accountKeys } from "../../src/deploy.mjs";
import { clients, NETWORKS } from "../../src/lib.mjs";

test("parallel gas estimates and a mined payment preserve balances and the sender nonce", async t => {
  const chain = await startDevchain({ port: 0 });
  const saved = NETWORKS.local.rpc;
  NETWORKS.local.rpc = "http://127.0.0.1:" + chain.server.address().port;
  t.after(async () => { NETWORKS.local.rpc = saved; await chain.close(); });
  const keys = accountKeys("local");
  const alice = clients("local", keys.alice);
  const bob = clients("local", keys.bob).account.address;
  const start = await alice.pub.getBalance({ address: bob });
  const value = parseEther("1");
  const raw = await alice.wallet.signTransaction({ to: bob, value, nonce: 0, type: "legacy", gas: 21000n, gasPrice: 2_000_000_000n });
  // Wallets routinely estimate their next payment while the node processes the previous submission.
  const estimate = { method: "eth_estimateGas", params: [{ from: alice.account.address, to: bob, value: "0x1" }] };
  const payload = [estimate, { method: "eth_sendRawTransaction", params: [raw] }, estimate, estimate];
  const response = await fetch(NETWORKS.local.rpc, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(payload.map((p, id) => ({ jsonrpc: "2.0", id, ...p }))) });
  assert.equal(response.status, 200);
  const replies = await response.json();
  for (const reply of replies) assert.equal(reply.error?.message, undefined);
  const rc = await alice.pub.getTransactionReceipt({ hash: replies[1].result });
  assert.equal(rc.status, "success");
  assert.equal(await alice.pub.getBalance({ address: bob }), start + value);
  assert.equal(await alice.pub.getTransactionCount({ address: alice.account.address }), 1);
});

test("gas estimation respects the transaction budget including calldata and access-list costs", async t => {
  const chain = await startDevchain({ port: 0 });
  const saved = NETWORKS.local.rpc;
  NETWORKS.local.rpc = "http://127.0.0.1:" + chain.server.address().port;
  t.after(async () => { NETWORKS.local.rpc = saved; await chain.close(); });
  const { account, pub, wallet } = clients("local", accountKeys("local").alice);
  const args = { account, to: PQC_KEY_STATUS, data: encodeFunctionData({
    abi: parseAbi(["function pqcKeyStatus(address account)"]), functionName: "pqcKeyStatus", args: [account.address],
  }), accessList: [{ address: PQC_KEY_STATUS, storageKeys: [] }] };
  // Price the real call by mining it. The same request must be estimable with its exact budget.
  const hash = await wallet.sendTransaction({ ...args, gas: 100_000n });
  const receipt = await pub.getTransactionReceipt({ hash });
  assert.equal(receipt.status, "success");
  assert.ok(receipt.gasUsed > 21_000n + 2_400n + 2_500n);
  assert.equal(await pub.estimateGas({ ...args, gas: receipt.gasUsed }), receipt.gasUsed);
  await assert.rejects(pub.estimateGas({ ...args, gas: receipt.gasUsed - 1n }), /out of gas/i);
  await assert.rejects(pub.estimateGas({ account, to: account.address, gas: 20_999n }), /intrinsic gas/i);
});
