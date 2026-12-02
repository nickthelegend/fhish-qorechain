// MIT · Copyright (c) 2026 Nivesh Gajengi
// Worker for the sponsored sealed-bid auction and confidential OTC demos on Diana.
// The VPS creates every signer here. Only public addresses, transactions and handles leave this process.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes, randomInt } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { db, manifest } from "./pool.mjs";
import { appConfig as cfg } from "./apps-db.mjs";
import { identity, nativeTx, bankSend, registerSigner, openEvmWindowMsg, fetchEvmWindow, rest, evmToQor,
  mldsa87, toHex, hexToBytes, keccak256, decodeEventLog } from "./chain.mjs";
import { openJournal, journalEntry } from "./journal.mjs";
import fs from "node:fs";
import { abi } from "../../packages/node/src/lib.mjs";
import { openDelivery } from "../../packages/node/src/client.mjs";
import { inputSealer } from "./apps-input.mjs";

const deps = createRequire(new URL("../../packages/node/package.json", import.meta.url));
const { encodeFunctionData, encodeDeployData } = deps("viem");
const { generateSealKeys, sealKeysFromSeed } = deps("@qorechain/qoreseal");
const dep = manifest();
const journal = openJournal(process.env.FHISH_APPS_JOURNAL ?? "/state/apps-journal.sqlite");
// Same creation bytecode as the audited Diana instances (creationBytecodeHash in deployments/diana.json).
const apps = JSON.parse(fs.readFileSync(new URL("./apps-artifacts.json", import.meta.url)));
const artifact = name => apps[name];
const ABI = { token: apps.FhishToken.abi, auction: apps.SealedAuction.abi, otc: apps.ConfidentialOTC.abi,
  registry: abi("SealKeyRegistry"), oracle: abi("FhishDecryptionOracle"), settlement: abi("FhishSettlement") };
const roles = ["house", "bidder1", "bidder2", "taker"];
const uqor = 10n ** 12n, until = () => BigInt(Math.floor(Date.now() / 1000) + 6 * 3600);
const iso = () => new Date().toISOString();
const short = e => (e?.shortMessage ?? e?.message ?? String(e)).split("\n")[0].slice(0, 200);
let encrypt;

// ---------------------------------------------------------------- accounts

function serviceWallet(role) {
  let row = db.prepare("SELECT * FROM app_wallets WHERE role=?").get(role);
  if (!row) {
    const signer = "0x" + randomBytes(32).toString("hex"), pq = randomBytes(32), seal = generateSealKeys().seed;
    db.prepare("INSERT OR IGNORE INTO app_wallets VALUES(?,?,?,?,?)").run(role, signer, pq, Buffer.from(seal), identity(signer, pq).account.address);
    row = db.prepare("SELECT * FROM app_wallets WHERE role=?").get(role);
  }
  const a = identity(row.signer, row.pq);
  assert.equal(a.account.address, row.address);
  return Object.assign(a, { role, seal: sealKeysFromSeed(new Uint8Array(row.seal)) });
}
function visitorWallet(row) {
  if (!row.signer) {
    const signer = "0x" + randomBytes(32).toString("hex"), pq = randomBytes(32);
    db.prepare("UPDATE app_visitors SET signer=?, pq=?, address=? WHERE id=? AND signer IS NULL").run(signer, pq, identity(signer, pq).account.address, row.id);
    row = db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id);
  }
  return identity(row.signer, row.pq);
}
const balanceUqor = async a => await a.pub.getBalance({ address: a.account.address }) / uqor;

// Persist the signed bytes before broadcast, so a retry can only resend the same nonce and payload.
async function send(a, key, call) {
  let row = db.prepare("SELECT raw,hash FROM app_txs WHERE key=?").get(key);
  if (!row) {
    const gasPrice = await a.pub.getGasPrice();
    if (gasPrice > 150000000000n || await a.pub.getChainId() !== 9800) throw Error("Diana fee or chain check failed");
    const data = call.bytecode ? encodeDeployData(call) : encodeFunctionData(call);
    const tx = { to: call.bytecode ? undefined : call.address, data, value: call.value ?? 0n };
    const gas = (await a.pub.estimateGas({ ...tx, account: a.account, gasPrice })) * 12n / 10n + 5000n;
    if (gas > 4000000n) throw Error("Transaction exceeds the demo gas allowance");
    const raw = await a.account.signTransaction({ ...tx, gas, gasPrice, type: "legacy", chainId: 9800,
      nonce: await a.pub.getTransactionCount({ address: a.account.address, blockTag: "pending" }) });
    row = { raw, hash: keccak256(raw) };
    db.prepare("INSERT INTO app_txs VALUES(?,?,?,?)").run(key, a.account.address, raw, row.hash);
  }
  const mined = await a.pub.getTransactionReceipt({ hash: row.hash }).catch(() => null);
  if (mined?.status === "success") return mined;
  if (mined) throw Error("Diana reverted " + key + " " + row.hash);
  if (!await a.pub.getTransaction({ hash: row.hash }).catch(() => null)) await a.wallet.sendRawTransaction({ serializedTransaction: row.raw });
  const receipt = await a.pub.waitForTransactionReceipt({ hash: row.hash, timeout: 90000 });
  if (receipt.status !== "success") throw Error("Diana reverted " + key + " " + row.hash);
  return receipt;
}
const sentHash = key => db.prepare("SELECT hash FROM app_txs WHERE key=?").get(key)?.hash ?? null;

async function ensureWindow(a, targets, { blocks = 17280, maxTxs = 400, maxValue = 4000000, minValue = 450000 } = {}) {
  const wanted = targets.map(t => t.toLowerCase()).sort().join();
  const good = w => w.live && w.remainingBlocks > 400n && w.remainingTxs >= 6n && w.remainingValue >= BigInt(minValue)
    && w.allowedTargets.map(t => t.toLowerCase()).sort().join() === wanted;
  if (good(await fetchEvmWindow({ rest, address: a.cosmos }))) return null;
  const hash = await nativeTx(a, [openEvmWindowMsg({ sender: a.cosmos, blocks, maxTxs, maxValue, allowedTargets: targets })]);
  if (!good(await fetchEvmWindow({ rest, address: a.cosmos }))) throw Error("EVM window not ready");
  return hash;
}

async function bindSeal(a, key, kem, xkey) {
  const kemHash = keccak256(kem);
  const current = await a.pub.readContract({ address: dep.sealKeys, abi: ABI.registry, functionName: "kemKeyHash", args: [a.account.address] });
  if (current === kemHash && !sentHash(key)) return null;
  const digest = await a.pub.readContract({ address: dep.sealKeys, abi: ABI.registry, functionName: "bindingDigest", args: [a.account.address, kemHash, xkey] });
  const sig = toHex(mldsa87.sign(a.pqc.secretKey, hexToBytes(digest)));
  return send(a, key, { address: dep.sealKeys, abi: ABI.registry, functionName: "register", args: [kem, xkey, toHex(a.pqc.publicKey), sig] });
}

// Service accounts: register once, keep an unscoped window (the seller deploys each round) and a bound seal key.
const checked = new Map();
async function readyService(role, house) {
  const a = serviceWallet(role);
  if (Date.now() - (checked.get(role) ?? 0) < 120000) return a;
  if (role !== "house" && await balanceUqor(a) < BigInt(cfg.serviceFloorUqor)) {
    const tx = await nativeTx(house, [bankSend(house.cosmos, evmToQor(a.account.address), cfg.serviceTopUpUqor)], { memo: "Fhish app demo " + role + " gas" });
    console.log("Topped up", role, tx);
  }
  if (await balanceUqor(a) < 200000n) throw Error(role + " is not funded");
  await registerSigner(a);
  await ensureWindow(a, [], { minValue: 450000 });
  await bindSeal(a, "bind:" + role + ":" + keccak256(toHex(a.seal.mlkemPublicKey)), toHex(a.seal.mlkemPublicKey), toHex(a.seal.x25519PublicKey));
  checked.set(role, Date.now());
  return a;
}

// ---------------------------------------------------------------- encrypted inputs

async function sealValue(a, value, app) {
  encrypt ??= await inputSealer(cfg.relayer, dep).catch(e => { encrypt = undefined; throw e; });
  return encrypt(value, a.account.address, app);
}

async function finalHandle(handle, timeout = 15 * 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = await fetch(cfg.relayer + "/handle/" + handle, { signal: AbortSignal.timeout(12000) }).catch(() => null);
    const claim = r?.ok ? await r.json() : null;
    if (claim?.postedDigest) {
      const args = [BigInt(claim.batchId), BigInt(claim.seq), handle, claim.postedDigest, claim.proof];
      const pub = serviceWallet("house").pub;
      if (await pub.readContract({ address: dep.settlement, abi: ABI.settlement, functionName: "verifyResult", args })) return claim;
    }
    await sleep(4000);
  }
  throw Error("Batch for " + handle + " is not final yet");
}

function events(receipt, address, contractAbi, name) {
  return receipt.logs.filter(l => l.address.toLowerCase() === address.toLowerCase()).flatMap(l => {
    try { const e = decodeEventLog({ abi: contractAbi, ...l }); return e.eventName === name ? [e.args] : []; } catch { return []; }
  });
}

// ---------------------------------------------------------------- state helpers

function saveVisitor(row, patch, state) {
  const data = { ...JSON.parse(row.data), ...patch };
  db.prepare("UPDATE app_visitors SET data=?, state=COALESCE(?,state), failures=0 WHERE id=?").run(JSON.stringify(data), state ?? null, row.id);
  return db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id);
}
function step(row, key, text, extra = {}) {
  const data = JSON.parse(row.data);
  const steps = { ...data.steps, [key]: { text, at: data.steps?.[key]?.at ?? iso(), updated: iso() } };
  return saveVisitor(row, { ...extra, steps });
}
function tx(row, key, hash, extra = {}) {
  const data = JSON.parse(row.data);
  return saveVisitor(row, { ...extra, txs: { ...data.txs, [key]: hash } });
}
function saveRound(round, patch, state) {
  const data = { ...JSON.parse(round.data), ...patch };
  db.prepare("UPDATE app_rounds SET data=?, state=COALESCE(?,state) WHERE id=?").run(JSON.stringify(data), state ?? null, round.id);
  return db.prepare("SELECT * FROM app_rounds WHERE id=?").get(round.id);
}

// ---------------------------------------------------------------- visitor account

async function prepareVisitor(row, house, targets, wrapUnits) {
  const v = visitorWallet(row);
  row = db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id);
  if (!JSON.parse(row.data).txs?.grant) {
    const memo = "Fhish app demo visitor " + row.id;
    const messages = [bankSend(house.cosmos, evmToQor(v.account.address), cfg.visitorGrantUqor)];
    const hash = await nativeTx(house, messages, { memo, journal: journalEntry(journal, memo, messages) });
    row = tx(step(row, "account", "Sponsored account funded on Diana"), "grant", hash);
  }
  await registerSigner(v);
  const windowHash = await ensureWindow(v, targets, { blocks: 4800, maxTxs: 8, maxValue: cfg.visitorGrantUqor - 60000, minValue: 300000 });
  if (windowHash) row = tx(row, "window", windowHash);
  const bound = await bindSeal(v, "visitor:" + row.id + ":bind", row.kem, row.xkey);
  if (bound) row = tx(row, "bind", bound.transactionHash);
  const wrap = await send(v, "visitor:" + row.id + ":wrap", { address: cfg.native, abi: ABI.token, functionName: "wrap", args: [v.account.address, BigInt(wrapUnits) * uqor], value: BigInt(wrapUnits) * uqor });
  row = tx(row, "wrap", wrap.transactionHash);
  return { v, row };
}

async function privateRead(row, v, label, handle) {
  const data = JSON.parse(row.data);
  if (data.reads?.some(r => r.label === label)) return row;
  const claim = await finalHandle(handle);
  const rc = await send(v, "visitor:" + row.id + ":read:" + label, { address: dep.oracle, abi: ABI.oracle, functionName: "requestUserDecryption", args: [handle] });
  return saveVisitor(row, { reads: [...(data.reads ?? []), { label, handle, hash: rc.transactionHash, batch: claim.batchId, digest: claim.postedDigest, at: iso() }] });
}

// Residual gas goes to the coprocessor, which paid to post these batches.
async function sweep(row, state) {
  if (row.signer) {
    const v = identity(row.signer, row.pq);
    const balance = await balanceUqor(v), fee = 30000n;
    if (balance > fee + 1000n && !JSON.parse(row.data).txs?.sweep) {
      const hash = await nativeTx(v, [bankSend(v.cosmos, evmToQor(dep.coprocessorAccount), String(balance - fee))], { maxFee: Number(fee), memo: "Fhish app demo settlement reimbursement" });
      row = tx(row, "sweep", hash);
    }
  }
  db.prepare("UPDATE app_visitors SET state=? WHERE id=?").run(state, row.id);
}

// ---------------------------------------------------------------- auction

async function openRound(house, head) {
  const live = db.prepare("SELECT * FROM app_rounds WHERE state IN ('creating','open') ORDER BY id DESC LIMIT 1").get();
  if (live && (live.state === "creating" || live.end_block - Number(head) >= cfg.joinBlocks)) return live;
  db.prepare("INSERT INTO app_rounds(end_block,state,created) VALUES(?,?,?)").run(Number(head) + cfg.biddingBlocks, "creating", Date.now());
  return db.prepare("SELECT * FROM app_rounds ORDER BY id DESC LIMIT 1").get();
}

async function buildRound(round, house) {
  const key = "round:" + round.id + ":";
  let data = JSON.parse(round.data);
  if (!data.auction) {
    const a = artifact("SealedAuction");
    const rc = await send(house, key + "deploy", { abi: a.abi, bytecode: a.bytecode, args: [cfg.native, cfg.goods, BigInt(cfg.deposit), BigInt(round.end_block)] });
    round = saveRound(round, { auction: rc.contractAddress, seller: house.account.address, txs: { deploy: rc.transactionHash } });
    data = JSON.parse(round.data);
  }
  const auction = data.auction, txs = { ...data.txs };
  txs.sellerOperator ??= (await send(house, key + "seller-operator", { address: cfg.goods, abi: ABI.token, functionName: "setOperator", args: [auction, until()] })).transactionHash;
  if (!txs.list) {
    const lot = sentHash(key + "list") ? null : await sealValue(house, cfg.lotUnits, auction);
    txs.list = (await send(house, key + "list", lot ? { address: auction, abi: ABI.auction, functionName: "list", args: [{ handle: lot.handle, proof: lot.proof }] } : {})).transactionHash;
  }
  round = saveRound(round, { txs });
  const demoBidders = [...(data.demoBidders ?? [])];
  for (const role of ["bidder1", "bidder2"]) {
    if (demoBidders.some(b => b.role === role)) continue;
    const b = await readyService(role, house), k = key + role + ":";
    const wrap = await send(b, k + "wrap", { address: cfg.native, abi: ABI.token, functionName: "wrap", args: [b.account.address, BigInt(cfg.deposit) * uqor], value: BigInt(cfg.deposit) * uqor });
    const op = await send(b, k + "operator", { address: cfg.native, abi: ABI.token, functionName: "setOperator", args: [auction, until()] });
    // Each demo bid is drawn on the VPS and encrypted there. Nobody, including the visitor, is shown its value.
    const sealed = sentHash(k + "bid") ? null : await sealValue(b, randomInt(Math.floor(cfg.deposit * 0.2), Math.floor(cfg.deposit * 0.8)), auction);
    const bid = await send(b, k + "bid", sealed ? { address: auction, abi: ABI.auction, functionName: "bid", args: [{ handle: sealed.handle, proof: sealed.proof }] } : {});
    const input = sealed ?? { handle: JSON.parse(round.data).demoBidders?.find(x => x.role === role)?.handle };
    demoBidders.push({ role, label: role === "bidder1" ? "Demo bidder 1" : "Demo bidder 2", address: b.account.address,
      wrap: wrap.transactionHash, operator: op.transactionHash, bid: bid.transactionHash, handle: input.handle ?? null, at: iso() });
    round = saveRound(round, { demoBidders });
  }
  return saveRound(round, {}, "open");
}

async function closeRound(round, house) {
  const key = "round:" + round.id + ":", data = JSON.parse(round.data), auction = data.auction;
  const visitors = db.prepare("SELECT * FROM app_visitors WHERE round=? AND kind='auction'").all(round.id);
  const bids = visitors.filter(v => JSON.parse(v.data).txs?.bid);
  if (!bids.length && !sentHash(key + "close")) {
    for (const v of visitors) if (!["done", "failed", "expired"].includes(v.state)) await sweep(saveVisitor(v, { error: "Bidding closed before a bid arrived. Start a new session." }), "expired");
    return saveRound(round, {}, "abandoned");
  }
  let reveal = data.reveal;
  if (!reveal?.closeTx) {
    const rc = await send(house, key + "close", { address: auction, abi: ABI.auction, functionName: "close", args: [] });
    const [request] = events(rc, dep.oracle, ABI.oracle, "DecryptionRequested");
    reveal = { closeTx: rc.transactionHash, closeBlock: Number(rc.blockNumber), requestId: String(request.id), handle: request.handle, closedAt: iso() };
    round = saveRound(round, { reveal }, "closing");
  }
  if (!await house.pub.readContract({ address: auction, abi: ABI.auction, functionName: "decided" })) return round;
  const receipt = await house.pub.readContract({ address: dep.oracle, abi: ABI.oracle, functionName: "receipts", args: [BigInt(reveal.requestId)] });
  const settled = (await house.pub.getContractEvents({ address: dep.oracle, abi: ABI.oracle, eventName: "DecryptionSettled",
    args: { id: BigInt(reveal.requestId) }, fromBlock: BigInt(reveal.closeBlock) }).catch(() => []))[0];
  const winner = await house.pub.readContract({ address: auction, abi: ABI.auction, functionName: "winner" });
  reveal = { ...reveal, winnerIndex: String(receipt[1]), ctDigest: receipt[2], batchId: String(receipt[3]), signers: [0, 1, 2].filter(j => (receipt[5] >> BigInt(j)) & 1n),
    receiptHash: receipt[7], settledTx: settled?.transactionHash ?? null, decidedAt: iso() };
  return saveRound(round, { reveal, winner }, "decided");
}

async function auctionVisitor(row, house) {
  const head = await house.pub.getBlockNumber();
  if (row.state === "queued") {
    let round = row.round ? db.prepare("SELECT * FROM app_rounds WHERE id=?").get(row.round) : await openRound(house, head);
    db.prepare("UPDATE app_visitors SET round=? WHERE id=?").run(round.id, row.id);
    row = step(db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id), "round", "Opening auction round " + round.id);
    if (round.state === "creating") round = await buildRound(round, house);
    if (round.state !== "open" || round.end_block - Number(head) < 40) {
      return saveVisitor(row, { error: "This round closed while your account was prepared. Start a new session." }, "expired");
    }
    row = step(row, "round", "Round " + round.id + " is open until block " + round.end_block);
    const auction = JSON.parse(round.data).auction;
    const prepared = await prepareVisitor(row, house, [cfg.native, dep.sealKeys, auction, dep.oracle], cfg.deposit);
    row = prepared.row;
    const op = await send(prepared.v, "visitor:" + row.id + ":operator", { address: cfg.native, abi: ABI.token, functionName: "setOperator", args: [auction, until()] });
    return step(tx(row, "operator", op.transactionHash), "account", "Ready to bid · 0.01 QOR deposit wrapped", {}) && saveVisitor(db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id), {}, "ready");
  }
  const round = db.prepare("SELECT * FROM app_rounds WHERE id=?").get(row.round);
  const auction = JSON.parse(round.data).auction, v = identity(row.signer, row.pq);
  if (row.state === "input_queued") {
    const request = JSON.parse(row.request);
    if (Number(head) >= round.end_block - 2) return saveVisitor(row, { error: "Bidding closed at block " + round.end_block + " before your bid could be mined." }, "expired");
    const rc = await send(v, "visitor:" + row.id + ":bid", { address: auction, abi: ABI.auction, functionName: "bid", args: [{ handle: request.handle, proof: request.proof }] });
    return step(tx(row, "bid", rc.transactionHash, { bidBlock: Number(rc.blockNumber), bidHandle: request.handle }), "bid", "Sealed bid mined in block " + rc.blockNumber, {}) && saveVisitor(db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id), {}, "bid");
  }
  if (row.state === "ready" && Number(head) >= round.end_block) {
    return sweep(saveVisitor(row, { error: "Bidding closed at block " + round.end_block + " without your bid." }), "expired");
  }
  if (row.state === "bid" && round.state === "decided") {
    const data = JSON.parse(round.data), won = data.winner.toLowerCase() === v.account.address.toLowerCase();
    let txs = JSON.parse(row.data).txs;
    if (!txs.settle) {
      const rc = await send(house, "round:" + round.id + ":settle:" + row.id, { address: auction, abi: ABI.auction, functionName: "settleBid", args: [v.account.address] });
      row = step(tx(row, "settle", rc.transactionHash), "settle", won ? "You won · your bid went to the seller and the rest of the deposit came back" : "Not the winner · the full deposit came back");
    }
    txs = JSON.parse(row.data).txs;
    if (won && !txs.lot) {
      const rc = await send(house, "round:" + round.id + ":lot", { address: auction, abi: ABI.auction, functionName: "collectLot", args: [] });
      row = tx(row, "lot", rc.transactionHash);
    }
    const handle = await v.pub.readContract({ address: cfg.native, abi: ABI.token, functionName: "confidentialBalanceOf", args: [v.account.address] });
    row = step(row, "read", "Waiting for the refund batch to become final");
    row = await privateRead(row, v, "Deposit returned to you", handle);
    if (won) {
      const lot = await v.pub.readContract({ address: cfg.goods, abi: ABI.token, functionName: "confidentialBalanceOf", args: [v.account.address] });
      row = await privateRead(row, v, "Lot you won (Goods)", lot);
    }
    row = step(row, "read", "Private read requested · open it in your tab", { result: { won, winner: data.winner } });
    return sweep(row, "done");
  }
  return row;
}

// ---------------------------------------------------------------- confidential OTC

async function tradeVisitor(row, house) {
  if (!cfg.otc) throw Error("Setup required · No ConfidentialOTC instance is configured.");
  if (row.state === "queued") {
    const taker = serviceWallet("taker");
    row = saveVisitor(row, { taker: { label: "Demo taker", address: taker.account.address } });
    const prepared = await prepareVisitor(row, house, [cfg.native, dep.sealKeys, cfg.otc, dep.oracle], cfg.deposit);
    row = prepared.row;
    const op = await send(prepared.v, "visitor:" + row.id + ":operator", { address: cfg.native, abi: ABI.token, functionName: "setOperator", args: [cfg.otc, until()] });
    row = step(tx(row, "operator", op.transactionHash), "account", "Ready to trade · 0.01 QOR wrapped as Native");
    return saveVisitor(row, {}, "ready");
  }
  const v = identity(row.signer, row.pq);
  if (row.state === "input_queued") {
    const request = JSON.parse(row.request), taker = await readyService("taker", house);
    const rc = await send(v, "visitor:" + row.id + ":offer", { address: cfg.otc, abi: ABI.otc, functionName: "offer",
      args: [taker.account.address, { handle: request.sell.handle, proof: request.sell.proof }, { handle: request.ask.handle, proof: request.ask.proof }] });
    const [offered] = events(rc, cfg.otc, ABI.otc, "Offered");
    row = step(tx(row, "offer", rc.transactionHash, { order: { id: String(offered.id), sellHandle: request.sell.handle, askHandle: request.ask.handle, block: Number(rc.blockNumber) } }),
      "offer", "Encrypted order " + offered.id + " mined in block " + rc.blockNumber);
    return saveVisitor(row, {}, "offered");
  }
  if (row.state === "offered") {
    const taker = await readyService("taker", house), order = JSON.parse(row.data).order, key = "visitor:" + row.id + ":taker:";
    let txs = JSON.parse(row.data).txs;
    if (!txs.accept) {
      // The taker's limit is encrypted on the VPS. The contract compares it with the ask without decrypting either.
      const sealed = sentHash(key + "accept") ? null : await sealValue(taker, cfg.takerCap, cfg.cash);
      const rc = await send(taker, key + "accept", sealed ? { address: cfg.cash, abi: ABI.token, functionName: "approve", args: [cfg.otc, sealed.handle, sealed.proof] } : {});
      row = step(tx(row, "accept", rc.transactionHash, { acceptHandle: sealed?.handle ?? JSON.parse(row.data).acceptHandle }), "accept", "Demo taker sealed its acceptance limit · block " + rc.blockNumber);
    }
    txs = JSON.parse(row.data).txs;
    if (!txs.fill) {
      const rc = await send(taker, key + "fill", { address: cfg.otc, abi: ABI.otc, functionName: "fill", args: [BigInt(order.id)] });
      row = step(tx(row, "fill", rc.transactionHash), "fill", "Settled on encrypted values in block " + rc.blockNumber);
    }
    const cash = await v.pub.readContract({ address: cfg.cash, abi: ABI.token, functionName: "confidentialBalanceOf", args: [v.account.address] });
    const native = await v.pub.readContract({ address: cfg.native, abi: ABI.token, functionName: "confidentialBalanceOf", args: [v.account.address] });
    row = step(row, "read", "Waiting for the settlement batch to become final");
    row = await privateRead(row, v, "Cash you received", cash);
    row = await privateRead(row, v, "Native left in your balance", native);
    row = await takerOpens(row, taker);
    row = step(row, "read", "Private reads requested · open them in your tab");
    return sweep(row, "done");
  }
  return row;
}

// The taker opens its own Native balance with its own key. Only the proof of opening is published, not the value.
async function takerOpens(row, taker) {
  const data = JSON.parse(row.data);
  if (data.takerOpening) return row;
  const handle = await taker.pub.readContract({ address: cfg.native, abi: ABI.token, functionName: "confidentialBalanceOf", args: [taker.account.address] });
  await finalHandle(handle);
  const rc = await send(taker, "visitor:" + row.id + ":taker:read", { address: dep.oracle, abi: ABI.oracle, functionName: "requestUserDecryption", args: [handle] });
  const nodeUrls = [0, 1, 2].map(i => cfg.relayer + "/node" + i);
  const opened = await openDelivery({ network: "diana", wallet: taker.wallet, dep, handle, sealKeys: taker.seal, nodeUrls,
    committeeKeyHashes: dep.txs.FhishCommittee.constructorArguments[0], receipt: rc });
  return saveVisitor(row, { takerOpening: { handle, hash: rc.transactionHash, nodes: opened.nodes, digest: opened.digest, at: iso() } });
}

// A committee node relays each auction reveal and reserves 1.5M gas for it. Keep each above that reserve.
let committeeChecked = 0;
async function committeeGas(house) {
  if (Date.now() - committeeChecked < 10 * 60000) return;
  committeeChecked = Date.now();
  for (const role of ["node0", "node1", "node2"]) {
    const address = dep.roles[role];
    if (await house.pub.getBalance({ address }) / uqor < 350000n) {
      const tx = await nativeTx(house, [bankSend(house.cosmos, evmToQor(address), 400000)], { memo: "Fhish app demo committee reveal gas" });
      console.log("Committee gas", role, tx);
    }
  }
}

// ---------------------------------------------------------------- loop

async function report(house, state, extra = {}) {
  const wallets = {};
  for (const role of roles) {
    const a = serviceWallet(role);
    wallets[role] = { address: a.account.address, balanceUqor: String(await balanceUqor(a).catch(() => -1n)) };
  }
  const data = { state, checkedAt: iso(), houseUqor: wallets.house.balanceUqor, wallets, otc: cfg.otc, ...extra };
  db.prepare("INSERT OR REPLACE INTO app_health VALUES(1,?)").run(JSON.stringify(data));
}

let lastReport = 0;
async function tick() {
  const house = serviceWallet("house");
  if (await balanceUqor(house) < 500000n) { await report(house, "setup_required", { reason: "Fund the house account" }); return false; }
  const pending = db.prepare("SELECT * FROM app_visitors WHERE state NOT IN ('done','failed','expired') ORDER BY id").all();
  await readyService("house", house);
  if (!pending.length) {
    for (const role of ["bidder1", "bidder2", "taker"]) await readyService(role, house);
    await committeeGas(house);
  }
  if (Date.now() - lastReport > 60000) { await report(house, "ok"); lastReport = Date.now(); }
  const head = await house.pub.getBlockNumber();
  for (const round of db.prepare("SELECT * FROM app_rounds WHERE state IN ('open','closing')").all()) {
    if (Number(head) >= round.end_block) {
      try { await closeRound(round, house); } catch (e) { console.error("Round", round.id, short(e)); }
    }
  }
  for (let row of pending) {
    if (Date.now() - row.issued > 2 * 3600000) { await sweep(saveVisitor(row, { error: "Session expired after two hours." }), "expired"); continue; }
    try {
      if (row.kind === "auction") await auctionVisitor(row, house);
      else await tradeVisitor(row, house);
    } catch (e) {
      console.error("Visitor", row.id, row.state, short(e));
      const fresh = db.prepare("SELECT * FROM app_visitors WHERE id=?").get(row.id), failures = fresh.failures + 1;
      const data = { ...JSON.parse(fresh.data), retry: short(e) };
      db.prepare("UPDATE app_visitors SET failures=?, data=? WHERE id=?").run(failures, JSON.stringify(data), row.id);
      if (failures >= 20) await sweep(saveVisitor(fresh, { error: "Diana could not finish this step: " + short(e) }), "failed").catch(() => {});
      else await sleep(Math.min(30000, 2000 * failures));
    }
  }
  return pending.length > 0 || db.prepare("SELECT count(*) AS n FROM app_rounds WHERE state IN ('open','closing')").get().n > 0;
}

console.log("Fhish app demo worker", serviceWallet("house").account.address);
for (;;) {
  const deadline = setTimeout(() => process.exit(1), 20 * 60000);
  let active = false;
  try { active = await tick(); } catch (e) { console.error("App demo tick deferred", short(e)); }
  finally { clearTimeout(deadline); }
  // Poll quickly only while a visitor or round is live. A new session is seen within ten seconds.
  for (let i = 0; i < (active ? 1 : 4) && !(i && db.prepare("SELECT 1 FROM app_visitors WHERE state='queued' OR state='input_queued'").get()); i++) await sleep(active ? 3000 : 2500);
}
