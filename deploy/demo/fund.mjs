// One-time initialization on the deployer's workstation. Input is the VPS public address.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { readSecret } from "../../packages/node/src/lib.mjs";
import { bankSend, identity, nativeTx, evmToQor, rest } from "./chain.mjs";
import { allowance, fundingFee, lastDay } from "./budget.mjs";
import { openJournal, journalEntry } from "./journal.mjs";

process.umask(0o077);
const address = process.argv[2], dep = JSON.parse(readFileSync("deployments/diana.json"));
assert.match(address ?? "", /^0x[0-9a-fA-F]{40}$/);
assert.equal(dep.chainId, 9800);
assert.ok(!Object.values(dep.roles).some(a => a.toLowerCase() === address.toLowerCase()));
const actor = identity(accountKeys("diana").deployer, Buffer.from(readSecret(".data/diana/keys/accounts/deployer.mldsa.seed"), "hex"));
assert.equal(actor.account.address.toLowerCase(), dep.deployer.toLowerCase());
const dir = ".data/demo-funding";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const db = openJournal(dir + "/refill-bootstrap.sqlite");
const payment = bankSend(actor.cosmos, evmToQor(address), allowance);
const memo = "Fhish judging refill 2026";
const journal = journalEntry(db, memo, payment);

// A different checkout or restored Mac may lack the local bootstrap journal.
// Search the deployer's bank transfers at a fixed head before any fresh signature.
async function checkFundingHistory() {
  const height = await actor.pub.getBlockNumber();
  const query = `message.sender='${actor.cosmos}' AND message.action='/cosmos.bank.v1beta1.MsgSend' AND tx.height<=${height}`;
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ query, page: String(page), limit: "20" });
    const response = await fetch(rest + "/cosmos/tx/v1beta1/txs?" + params, { signal: AbortSignal.timeout(15000) });
    assert.ok(response.ok, "Funding history unavailable");
    const { txs, tx_responses, total } = await response.json();
    assert.ok(Array.isArray(txs) && Array.isArray(tx_responses) && /^\d+$/.test(total));
    assert.equal(txs.length, tx_responses.length);
    if (txs.some((tx, i) => tx.body.memo === memo && Number(tx_responses[i].code) === 0)) {
      throw Error("Diana already records this funding. Recover the original journal.");
    }
    if (20 * page >= Number(total)) return;
    assert.equal(txs.length, 20);
  }
}
try {
  assert.equal(await actor.pub.getChainId(), 9800);
  if (!journal.read()) {
    assert.ok(new Date().toISOString().slice(0, 10) <= lastDay, "Judging has ended");
    await checkFundingHistory();
    assert.equal(await actor.pub.getBalance({address}), 0n, "Refusing to fund an existing balance");
    assert.equal(await actor.pub.getTransactionCount({address}), 0, "Refusing to fund a used wallet");
  }
  const tx = await nativeTx(actor, [payment], { journal, maxFee: fundingFee, memo });
  console.log("Confirmed one-time Diana funding", tx, address);
} catch {
  process.exitCode = 1;
  console.error("Funding unconfirmed. Preserve the bootstrap journal and retry with the same VPS wallet.");
} finally { db.close(); }
