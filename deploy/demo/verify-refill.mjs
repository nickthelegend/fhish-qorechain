// Read only. Match the VPS heartbeat to the actual bank sends in Diana's transaction index.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { readFileSync } from "node:fs";
import { rest, evmToQor, nativeChain } from "./chain.mjs";
import { grantUqor, settlementUqor, refillFee } from "./budget.mjs";

const deployment = JSON.parse(readFileSync(new URL("../../deployments/diana.json", import.meta.url)));
const expected = process.argv[2];
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.json();
}
async function verify() {
  const { refill } = await get("https://fhish-api.201-18-198-162.sslip.io/status");
  assert.ok(["ok", "finished"].includes(refill.state), "Refill health: " + refill.state);
  if (expected) assert.equal(refill.wallet.toLowerCase(), expected.toLowerCase());
  assert.ok(!Object.values(deployment.roles).some(a => a.toLowerCase() === refill.wallet.toLowerCase()));
  const { day, address, amount, tx, prepared } = refill.lastRefill;
  assert.match(tx, /^[0-9A-F]{64}$/i);
  assert.equal(prepared, 1);
  // The confirmed preview preceded the December 2 schedule, which dropped the separate settlement grant.
  const preview = tx === "66A3988658E89707FCBC69BE4C2867EE2CDFDD0D094C04321D519BFCA0FB3085";
  assert.ok(Number.isSafeInteger(amount) && amount > 0 && amount <= (preview ? 375000 : grantUqor));
  const { default_node_info } = await get(rest + "/cosmos/base/tendermint/v1beta1/node_info");
  assert.equal(default_node_info.network, nativeChain);
  const result = await get(rest + "/cosmos/tx/v1beta1/txs/" + tx);
  assert.equal(result.tx_response.txhash, tx);
  assert.equal(result.tx_response.code, 0);
  assert.ok(BigInt(result.tx_response.height) > 0n);
  const expectedSends = [[address, amount]];
  if (preview) expectedSends.push([deployment.coprocessorAccount, 100000]);
  else if (settlementUqor) expectedSends.push([deployment.coprocessorAccount, settlementUqor]);
  assert.equal(result.tx.body.messages.length, expectedSends.length);
  for (const [i, [to, value]] of expectedSends.entries()) {
    const message = result.tx.body.messages[i];
    assert.equal(message["@type"], "/cosmos.bank.v1beta1.MsgSend");
    assert.equal(message.from_address, evmToQor(refill.wallet));
    assert.equal(message.to_address, evmToQor(to));
    assert.deepEqual(message.amount, [{denom:"uqor", amount:String(value)}]);
  }
  const fees = result.tx.auth_info.fee.amount;
  assert.equal(fees.length, 1);
  assert.equal(fees[0].denom, "uqor");
  assert.ok(BigInt(fees[0].amount) <= BigInt(preview ? 50000 : refillFee));
  console.log("Verified Diana refill", JSON.stringify({day, wallet:refill.wallet, address, amountUqor:amount, tx, height:result.tx_response.height}));
}
const deadline = Date.now() + (process.argv.includes("--wait") ? 5 * 60000 : 0);
for (;;) {
  try { await verify(); break; }
  catch (e) {
    if (Date.now() >= deadline) {
      console.error("Public status and Diana refill could not be verified:", e.message);
      process.exitCode = 1;
      break;
    }
    await sleep(5000);
  }
}
