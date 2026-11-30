// Run inside the existing harness, after its watchtower/finality drill. Every private assertion opens two sealed KMS replies.
import assert from "node:assert/strict";
import { createPublicClient, createWalletClient, defineChain, http, keccak256, stringToHex, toHex, zeroAddress } from "viem";
import { generateSealKeys } from "@qorechain/qoreseal";
import { mldsa87 } from "@qorechain/pqc";
import { startDevchain } from "../../../devchain/src/server.mjs";
import { clients, signDigest } from "../lib.mjs";
import { useCases, events } from "./index.mjs";
import { relayBridge } from "./bridge.mjs";

export async function runUseCases({ network, dep, users, keys, pub, nodeUrls, committeeKeyHashes, relayer, settled, mine, waitFor, step, includeBridge = true, checks = {} }) {
  const actor = u => useCases({ ...u, pub, network, dep, relayer, nodeUrls, committeeKeyHashes, gas: 18_000_000n });
  const A = actor(users.alice), B = actor(users.bob);
  const alice = users.alice.account.address, bob = users.bob.account.address;
  const third = clients(network, keys.agent);
  const carol = third.account.address;
  const mldsa = mldsa87.keygen();
  const registration = new TextEncoder().encode(`qorechain-pqc-register|98000|${carol.toLowerCase()}`);
  await pub.request({ method: "qore_devRegisterPqcKey", params: [carol, toHex(mldsa.publicKey), toHex(mldsa87.sign(mldsa.secretKey, registration))] });
  const C = actor({ ...third, sealKeys: generateSealKeys() });
  await C.register(mldsa);

  const deployed = {};
  const deploy = async (name, args, label = name) => {
    const rc = await A.deploy(name, args);
    deployed[label] = { address: rc.contractAddress, tx: rc.transactionHash };
    return rc.contractAddress;
  };
  const core = [dep.executor, dep.oracle];
  const createToken = (label, mode = 0, asset = zeroAddress, unit = 1n) =>
    deploy("FhishToken", [...core, mode, asset, unit, 6, label, label], label);
  const open = async (sdk, handle, expected) => {
    const r = await sdk.decrypt(handle);
    assert.equal(r.value, BigInt(expected));
    assert.ok(new Set(r.nodes).size >= 2);
    return { value: String(r.value), handle, tx: r.tx, nodes: r.nodes };
  };
  const balance = async (address, sdk, holder, expected) =>
    open(sdk, await sdk.token(address).read("confidentialBalanceOf", [holder]), expected);
  const receiptFor = async (rc) => {
    const [request] = events(rc, "FhishDecryptionOracle", dep.oracle, "DecryptionRequested");
    await settled();
    const receipt = await waitFor("threshold receipt", async () => {
      const r = await A.contract("FhishDecryptionOracle", dep.oracle).read("receipts", [request.id]);
      return r[6] > 0n ? r : null;
    });
    assert.equal(receipt[0], request.handle);
    return { id: String(request.id), value: String(receipt[1]), receiptHash: receipt[7], signers: String(receipt[5]), tx: rc.transactionHash };
  };
  async function denied(attempt) {
    await assert.rejects(attempt, /reverted|revert/i);
  }
  const until = 2n ** 48n - 1n;
  const cash = await createToken("Cash"), goods = await createToken("Goods");
  const cashA = A.token(cash), cashB = B.token(cash), goodsA = A.token(goods);

  async function tokenScenario() {
    await checks.token?.({ cash, cashA, bob });
    await cashA.mint(alice, 2000); await cashA.mint(bob, 200); await cashA.mint(carol, 100);
    await goodsA.mint(alice, 1000); await goodsA.mint(bob, 30);
    await cashA.send(bob, 11); await cashA.approve(bob, 7);
    await cashB.sendFrom(alice, carol, 5); await cashB.sendFrom(alice, carol, 3);
    await cashA.send(alice, 20); await cashA.burn(4);
    await cashA.mint(bob, 2n ** 64n - 1n); // supply cap selects zero
    await cashA.operator(bob, until); await cashB.sendFrom(alice, carol, 2); await cashA.operator(bob, 0);
    await settled();
    const allowance = await open(B, await cashA.read("confidentialAllowance", [alice, bob]), 2);
    await cashA.setAuditor(carol);
    const audit = await C.token(cash).viewBalance(alice);
    assert.equal(audit.value, 1978n);
    await cashA.setAuditor(bob);
    await denied(() => C.token(cash).write("requestBalanceView", [alice]));
    await cashA.grantView(carol, true);
    const grant = await C.token(cash).viewBalance(alice);
    assert.equal(grant.value, 1978n);
    await cashA.grantView(carol, false);
    await denied(() => C.token(cash).write("requestBalanceView", [alice]));
    step("Confidential token: private issuance, burn, self-transfer, encrypted allowance, expiring operator, auditor rotation and revoked view grant", {
      balances: [await balance(cash, A, alice, 1978), await balance(cash, B, bob, 211), await balance(cash, C, carol, 107)],
      allowance, auditReceipt: audit.confirmation, viewReceipt: grant.confirmation,
    });
  }

  async function nativeScenario() {
    const native = await createToken("Native", 2, zeroAddress, 10n ** 12n);
    const nat = B.token(native);
    await nat.wrapNative(bob, 7n * 10n ** 12n);
    const withdrawal = await receiptFor(await nat.unwrap(3));
    assert.equal(withdrawal.value, "3");
    const before = await pub.getBalance({ address: carol });
    const payout = await nat.collect(carol);
    assert.equal(await pub.getBalance({ address: carol }) - before, 3n * 10n ** 12n);
    step("Native converter: encrypted withdrawal settled and collected", { withdrawal, payout: payout.transactionHash, balance: await balance(native, B, bob, 4) });
  }

  async function payrollScenario() {
    const payroll = await deploy("PrivatePayroll", [cash]);
    await cashA.operator(payroll, until);
    const run = keccak256(stringToHex("payroll-1"));
    const batch = await A.payroll(payroll).pay(run, [{ employee: bob, salary: 17 }, { employee: carol, salary: 9 }]);
    await checks.payroll?.({ A, payroll, run });
    const slips = events(batch, "PrivatePayroll", payroll, "Payslip");
    assert.equal(slips.length, 2);
    await settled();
    const payrollAudit = await cashB.auditMovement(slips[1].paid);
    assert.equal(payrollAudit.value, 9n);
    step("Payroll: two encrypted salaries delivered and the auditor verified a signed payslip", {
      run: batch.transactionHash, auditorReceipt: payrollAudit.confirmation, bob: await balance(cash, B, bob, 228), carol: await balance(cash, C, carol, 116),
    });
  }

  async function auctionScenario() {
    const end = await pub.getBlockNumber() + 22n;
    const auction = await deploy("SealedAuction", [cash, goods, 40n, end]);
    await goodsA.operator(auction, until); await cashB.operator(auction, until); await C.token(cash).operator(auction, until);
    await A.auction(auction).list(5);
    await checks.auction?.({ A, auction });
    const bid1 = await B.auction(auction).bid(23), bid2 = await C.auction(auction).bid(checks.losingBid ?? 19);
    await mine(Number(end - await pub.getBlockNumber()));
    const winner = await receiptFor(await A.auction(auction).close());
    const winnerAddress = await A.contract("SealedAuction", auction).read("winner");
    assert.equal(winnerAddress.toLowerCase(), bob.toLowerCase());
    await A.auction(auction).settle(bob); await A.auction(auction).settle(carol);
    await A.auction(auction).collectLot(); await settled();
    step("Auction: the committee opens only the winning bidder index, the seller receives payment and the losing deposit returns in full", {
      bids: [bid1.transactionHash, bid2.transactionHash], winnerAddress, winner,
      winnerLotBalance: await balance(goods, B, bob, 35), refundBalance: await balance(cash, C, carol, 116), seller: await balance(cash, A, alice, 1975),
    });
  }

  async function swapScenario() {
    const otc = await deploy("ConfidentialOTC", [cash, goods]);
    await cashA.operator(otc, until);
    await B.token(goods).approve(otc, 2);
    const offer = await A.otc(otc).offer(bob, 15, 3);
    await B.otc(otc).fill(0n); // allowance below the encrypted quote
    await settled();
    await balance(cash, B, bob, 205); await balance(goods, B, bob, 35);
    await B.token(goods).approve(otc, 3);
    const fill = await B.otc(otc).fill(0n);
    await B.otc(otc).fill(0n); // a completed order cannot pay twice
    await settled();
    step("OTC: an underfunded quote changes neither wallet; the funded fill exchanges both encrypted legs exactly once", {
      offer: offer.transactionHash, fill: fill.transactionHash, base: await balance(cash, B, bob, 220), quote: await balance(goods, B, bob, 32),
    });
  }

  async function lendingScenario() {
    const lending = await deploy("PrivateLending", [goods, cash, 2]);
    await cashA.send(lending, 40);
    await B.token(goods).operator(lending, until); await cashB.operator(lending, until);
    const loan = B.lending(lending);
    await loan.deposit(20); await loan.borrow(8); await loan.borrow(3);
    await loan.repay(2); await loan.withdraw(4); await loan.liquidate(bob);
    const hr = await loan.health();
    const [health] = events(hr, "PrivateLending", lending, "Health");
    await settled();
    const fraction = [await open(B, health.collateral, 16), await open(B, health.requiredCollateral, 12)];
    await A.lending(lending).price(3);
    const liq = await C.lending(lending).liquidate(bob);
    await settled();
    const [collateral, debt] = await A.contract("PrivateLending", lending).read("positions", [bob]);
    step("Lending: encrypted collateral gates borrowing and withdrawals, then a price change permits liquidation", {
      healthBefore: fraction, liquidation: liq.transactionHash, collateral: await open(B, collateral, 0), debt: await open(B, debt, 0),
      lenderCollateral: await balance(goods, A, alice, 1014), borrowerCash: await balance(cash, B, bob, 226),
    });
  }

  async function votingScenario() {
    const close = await pub.getBlockNumber() + 15n;
    const tally = await deploy("SecretTally", [...core, close]);
    await A.voting(tally).vote(true); await B.voting(tally).vote(false); await C.voting(tally).vote(true);
    await denied(() => B.voting(tally).vote(true));
    await mine(Number(close - await pub.getBlockNumber()));
    const count = await receiptFor(await B.voting(tally).close());
    assert.equal(await A.contract("SecretTally", tally).read("yesVotes"), 2n);
    step("Secret Tally: three private ballots, duplicate rejected and only the closing count opened", { count });
  }

  async function scoreScenario() {
    const score = await deploy("SalaryBandScore", [...core, alice, [3n, 2n, 5n], 100n, 700n, 40n, 60n]);
    const scored = await receiptFor(await B.score(score).credit([120, 90, 40]));
    const inBand = await receiptFor(await B.score(score).band(60));
    const outside = await receiptFor(await C.score(score).band(39));
    assert.deepEqual([scored.value, inBand.value, outside.value], ["1", "1", "0"]);
    step("Salary band and credit: the model and inclusive salary band publish their decisions", { scored, inBand, outside });
  }

  async function airdropScenario() {
    const drop = await deploy("PrivateAirdrop", [cash]);
    await cashA.operator(drop, until);
    const allocation = await A.airdrop(drop).allocate(bob, 13);
    await denied(() => C.airdrop(drop).claim());
    const claim = await B.airdrop(drop).claim();
    await denied(() => B.airdrop(drop).claim());
    await settled();
    step("Airdrop: an eligible recipient claims escrowed tokens once", {
      allocation: allocation.transactionHash, claim: claim.transactionHash, balance: await balance(cash, B, bob, 239),
    });
  }

  async function mandateScenario() {
    const mandate = await deploy("MultiLimitMandate", [cash, carol]);
    const settings = A.mandate(mandate), agent = C.mandate(mandate);
    await cashA.send(mandate, 18); await settings.configure(8, 6);
    await settings.setPayee(bob, 7); await settings.setPayee(alice, 10);
    const pays = [];
    for (const [to, amount] of [[bob, 7], [bob, 4], [bob, 4], [bob, 3], [alice, 2], [alice, 1]]) {
      pays.push((await agent.pay(to, amount)).transactionHash);
    }
    await settled();
    const remaining = await A.contract("MultiLimitMandate", mandate).read("remaining");
    await denied(() => C.contract("FhishDecryptionOracle", dep.oracle).write("requestUserDecryption", [remaining]));
    step("Agent mandate: per-payment, per-payee and aggregate caps are enforced independently", {
      pays, remaining: await open(A, remaining, 0), payeeBalance: await balance(cash, B, bob, 246),
    });
  }

  await tokenScenario();
  await nativeScenario();
  await payrollScenario();
  await auctionScenario();
  await swapScenario();
  await lendingScenario();
  await votingScenario();
  await scoreScenario();
  await airdropScenario();
  await mandateScenario();
  if (includeBridge) await bridgeScenario({ A, B, bob, alice, keys, deploy, createToken, receiptFor, settled, balance, step, pub, denied });
  step("Use case deployments", deployed);
}

async function bridgeScenario({ A, B, bob, alice, keys, deploy, createToken, receiptFor, settled, balance, step, pub, denied }) {
  const src = await startDevchain({ port: 0, chainId: 98001 });
  try {
    const transport = http(`http://127.0.0.1:${src.server.address().port}`);
    const chain = defineChain({ id: 98001, name: "Bridge source", nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 }, rpcUrls: { default: { http: [transport.url] } } });
    const source = createPublicClient({ chain, transport, cacheTime: 0, pollingInterval: 100 });
    const wallet = createWalletClient({ chain, transport, account: clients("local", keys.alice).account });
    const S = useCases({ pub: source, wallet, gas: 10_000_000n });
    const pair = mldsa87.keygen();
    const witness = { publicKey: toHex(pair.publicKey), sign: digest => signDigest(pair.secretKey, digest) };
    const keyHash = keccak256(witness.publicKey);
    const escrow = (await S.deploy("BridgeEscrow", [98000n, keyHash])).contractAddress;
    const eth = S.contract("BridgeEscrow", escrow);
    const backing = await deploy("BridgedQOR", [98001n, keyHash]);
    const bridged = A.contract("BridgedQOR", backing);
    const wrapper = await createToken("BridgeConverter", 1, backing);
    await bridged.write("bindConverter", [wrapper]);
    await eth.write("bindPeer", [backing]); await bridged.write("bindPeer", [escrow]);
    const lock = await eth.write("lock", [bob], 12n * 10n ** 12n);
    const forward = { source, destination: backing, endpoint: bridged, tx: lock.transactionHash, witness };
    const mint = await relayBridge(forward);
    await denied(() => relayBridge(forward));
    await settled(); await balance(wrapper, B, bob, 12);
    const tok = B.token(wrapper);
    const withdrawal = await receiptFor(await tok.unwrap(5));
    await tok.collect(bob);
    const publicToken = B.contract("BridgedQOR", backing);
    await publicToken.write("approve", [wrapper, 2n]); await tok.wrap(bob, 2n);
    const burn = await publicToken.write("returnToSource", [alice, 3n]);
    const release = await relayBridge({ source: pub, destination: escrow, endpoint: eth, witness, tx: burn.transactionHash });
    const payout = await eth.write("collect", [bob]);
    assert.equal(await source.getBalance({ address: escrow }), 9n * 10n ** 12n);
    assert.equal(await publicToken.read("totalSupply"), 9n);
    await settled();
    step("Bridge and ERC-20 converter: lock on 98001, receive confidential units on 98000, unwrap, rewrap and return to source", {
      sourceChain: 98001, destinationChain: 98000, escrow, backing, wrapper, lock: lock.transactionHash, mint: mint.transactionHash,
      withdrawal, burn: burn.transactionHash, release: release.transactionHash, payout: payout.transactionHash,
      backingUnits: "9", confidentialBalance: await balance(wrapper, B, bob, 9),
    });
  } finally { await src.close(); }
}
