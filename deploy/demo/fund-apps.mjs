// One-time setup for the auction and trading demos, run on the deployer's workstation.
//   node deploy/demo/fund-apps.mjs otc      deploy ConfidentialOTC(Native, Cash) from the deployer
//   node deploy/demo/fund-apps.mjs fund     move the sponsor budget to the VPS house account (public address from /health)
//   node deploy/demo/fund-apps.mjs mint     Alice, the Cash/Goods issuer, mints the lot stock and the taker's Cash
// Keys come from the existing .env and .data seeds. Only public addresses are read from the VPS.
import assert from "node:assert/strict";
import fs from "node:fs";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { clients, readSecret } from "../../packages/node/src/lib.mjs";
import { bankSend, identity, nativeTx, evmToQor, openEvmWindowMsg, fetchEvmWindow, rest, encodeFunctionData } from "./chain.mjs";
import { openJournal, journalEntry } from "./journal.mjs";
import { inputSealer } from "./apps-input.mjs";
import { createRequire } from "node:module";
const { encodeDeployData, parseAbi } = createRequire(new URL("../../packages/node/package.json", import.meta.url))("viem");

process.umask(0o077);
const manifestPath = "deployments/diana.json", configPath = "deploy/demo/apps-config.json";
const dep = JSON.parse(fs.readFileSync(manifestPath)), cfg = JSON.parse(fs.readFileSync(configPath));
const apps = JSON.parse(fs.readFileSync("deploy/demo/apps-artifacts.json"));
assert.equal(dep.chainId, 9800);
const keys = accountKeys("diana");
const actor = role => identity(keys[role], Buffer.from(readSecret(`.data/diana/keys/accounts/${role === "alice" ? "user_alice" : role === "bob" ? "user_bob" : role}.mldsa.seed`), "hex"));
fs.mkdirSync(".data/demo-funding", { recursive: true, mode: 0o700 });
const journal = openJournal(".data/demo-funding/apps-bootstrap.sqlite");
const health = async () => (await fetch("https://fhish-demo.201-18-198-162.sslip.io/health").then(r => r.json())).apps;
const explorer = hash => "https://explore.qore.network/tx/" + hash;

async function window(a, targets, maxTxs, maxValue) {
  const w = await fetchEvmWindow({ rest, address: a.cosmos });
  const same = w.allowedTargets.map(t => t.toLowerCase()).sort().join() === targets.map(t => t.toLowerCase()).sort().join();
  if (w.live && same && w.remainingTxs >= BigInt(maxTxs) && w.remainingValue >= BigInt(maxValue) && w.remainingBlocks > 300n) return null;
  return nativeTx(a, [openEvmWindowMsg({ sender: a.cosmos, blocks: 1200, maxTxs, maxValue, allowedTargets: targets })]);
}
async function call(a, request) {
  const gasPrice = await a.pub.getGasPrice();
  assert.ok(gasPrice <= 150000000000n);
  const gas = (await a.pub.estimateGas({ ...request, account: a.account, gasPrice })) * 12n / 10n + 5000n;
  const hash = await a.wallet.sendTransaction({ ...request, gas, gasPrice, type: "legacy" });
  const rc = await a.pub.waitForTransactionReceipt({ hash });
  assert.equal(rc.status, "success", "reverted " + hash);
  return rc;
}

const mode = process.argv[2];
if (mode === "otc") {
  assert.equal(cfg.otc, null, "ConfidentialOTC is already configured");
  const deployer = actor("deployer");
  assert.equal(deployer.account.address.toLowerCase(), dep.deployer.toLowerCase());
  const windowTx = await window(deployer, [], 2, 300000);
  const rc = await call(deployer, { data: encodeDeployData({ abi: apps.ConfidentialOTC.abi, bytecode: apps.ConfidentialOTC.bytecode, args: [cfg.native, cfg.cash] }) });
  const code = await deployer.pub.getCode({ address: rc.contractAddress });
  assert.ok(code && code.length > 2);
  const native = (await fetch(`${rest}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`ethereum_tx.ethereumTxHash='${rc.transactionHash}'`)}`).then(r => r.json()).catch(() => ({})))?.tx_responses?.[0]?.txhash ?? null;
  dep.useCases.ConfidentialOTCLive = rc.contractAddress.toLowerCase();
  dep.txs.ConfidentialOTCLive = { contract: "ConfidentialOTC", address: rc.contractAddress.toLowerCase(), hash: rc.transactionHash, block: Number(rc.blockNumber),
    gasUsed: String(rc.gasUsed), effectiveGasPriceWei: String(rc.effectiveGasPrice), sender: deployer.account.address, nativeHash: native,
    explorer: explorer(native ?? rc.transactionHash), windowTx, creationBytecodeHash: dep.txs.ConfidentialOTC.creationBytecodeHash,
    constructorArguments: [cfg.native, cfg.cash], purpose: "Live trading demo: Native (wrapped test QOR) sold for Cash" };
  fs.writeFileSync(manifestPath, JSON.stringify(dep, null, 2) + "\n");
  fs.writeFileSync(configPath, JSON.stringify({ ...cfg, otc: rc.contractAddress.toLowerCase() }, null, 2) + "\n");
  console.log(JSON.stringify({ otc: rc.contractAddress, tx: rc.transactionHash, native }));
} else if (mode === "fund") {
  const svc = await health();
  const house = svc?.wallets?.house?.address;
  assert.match(house ?? "", /^0x[0-9a-fA-F]{40}$/);
  assert.ok(!Object.values(dep.roles).some(a => a.toLowerCase() === house.toLowerCase()));
  // Testnet QOR from the funded demo roles. Each transfer is journaled before broadcast.
  // Round 1 (launch): Alice 4, Bob 3, deployer 2.5. Round 2 (after the first runs): Alice 2, deployer 2.
  const round = process.argv[3] === "2" ? 2 : 1;
  const plan = round === 1 ? [["alice", 4000000], ["bob", 3000000], ["deployer", 2500000]] : [["alice", 2000000], ["deployer", 2000000]];
  for (const [role, uqor] of plan) {
    const a = actor(role), memo = "Fhish app demo sponsor " + role + (round === 1 ? "" : " round " + round);
    const message = bankSend(a.cosmos, evmToQor(house), uqor);
    const tx = await nativeTx(a, [message], { memo, journal: journalEntry(journal, memo, message) });
    console.log(JSON.stringify({ from: role, uqor, tx, explorer: explorer(tx) }));
  }
} else if (mode === "mint") {
  const svc = await health(), alice = actor("alice");
  const registry = dep.sealKeys;
  const targets = { house: [cfg.goods, 1000000000n], taker: [cfg.cash, 1000000000n] };
  const seal = await inputSealer(cfg.relayer, dep);
  const windowTx = await window(alice, [cfg.cash, cfg.goods], 3, 400000);
  if (windowTx) console.log(JSON.stringify({ aliceWindow: windowTx }));
  const kem = parseAbi(["function kemKeyHash(address) view returns (bytes32)"]);
  for (const [role, [token, units]] of Object.entries(targets)) {
    const to = svc.wallets[role].address;
    assert.notEqual(await alice.pub.readContract({ address: registry, abi: kem, functionName: "kemKeyHash", args: [to] }), "0x" + "0".repeat(64), role + " has no seal key yet");
    const memo = "mint:" + role + ":" + to;
    if (journal.prepare("SELECT 1 FROM native_tx WHERE id=?").get(memo)) { console.log("already minted", role); continue; }
    const input = await seal(units, alice.account.address, token);
    const rc = await call(alice, { to: token, data: encodeFunctionData({ abi: apps.FhishToken.abi, functionName: "privateMint", args: [to, input.handle, input.proof] }) });
    journal.prepare("INSERT INTO native_tx VALUES(?,?,?)").run(memo, JSON.stringify({ token, to }), Buffer.from(rc.transactionHash));
    console.log(JSON.stringify({ minted: role, token, to, tx: rc.transactionHash }));
  }
} else {
  console.error("Usage: node deploy/demo/fund-apps.mjs otc|fund|mint");
  process.exitCode = 1;
}
