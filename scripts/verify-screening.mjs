// MIT · Copyright (c) 2026 Nivesh Gajengi
// Read only. Run from a built checkout. Redirect stdout to keep a dated snapshot.
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { abi } from "../packages/node/src/lib.mjs";
import { leaf, merkleProof, merkleRoot } from "../packages/node/src/shared.mjs";

const require = createRequire(new URL("../packages/node/package.json", import.meta.url));
const {
  createPublicClient,
  decodeFunctionData,
  http,
  keccak256,
  parseAbi,
  parseEventLogs,
  size,
} = require("viem");
const { hexToBech32 } = require("@qorechain/rdk");
const json = (path) => JSON.parse(fs.readFileSync(path));
const proof = (name) => json("docs/proof/" + name + ".json");
const dep = json("deployments/diana.json");
const snapshot = proof("claims-diana-readback");
const walkthrough = proof("diana-e2e");
const gate = json("cross-vm/diana.json");
const api = "https://fhish-api.201-18-198-162.sslip.io";
const rest = "https://api-testnet.qore.host";
const rpc = "https://evm-testnet.qore.host";
const pub = createPublicClient({ transport: http(rpc) });

async function get(url, height) {
  const headers = height ? { "x-cosmos-block-height": String(height) } : {};
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (height) assert.equal(response.headers.get("x-cosmos-block-height"), String(height));
  assert.ok(response.ok, url + " HTTP " + response.status);
  return response.json();
}
const head = await pub.getBlockNumber();
assert.equal(await pub.getChainId(), 9800);
const at = (address, contract, functionName, args = [], blockNumber = head) =>
  pub.readContract({ address, abi: abi(contract), functionName, args, blockNumber });
const output = { checkedAtUTC: new Date().toISOString(), rpc, rest, chainId: 9800, block: head };
const [service, health, tower] = await Promise.all([
  get(api + "/status"),
  get("https://fhish-demo.201-18-198-162.sslip.io/health"),
  get(api + "/watchtower/status"),
]);
for (const field of ["executor", "settlement", "inputProofScheme", "inputKeyHash", "inputCrsHash"]) {
  assert.equal(service[field], dep[field]);
}
assert.equal(health.apps.otc.toLowerCase(), dep.useCases.ConfidentialOTCLive);
assert.equal(tower.settlement.toLowerCase(), dep.settlement);
output.services = {
  api: {
    network: service.network,
    ops: service.ops,
    batches: service.batches,
    inputProofScheme: service.inputProofScheme,
  },
  demo: {
    ready: health.ready,
    paySessions: health.paySessions,
    refillPolicy: health.refill.policy,
    targetReady: health.refill.targetReady,
    dailyCap: health.refill.dailyCap,
    reserveUqor: health.refill.reserveUqor,
    checkedAt: health.refill.checkedAt,
    otc: health.apps.otc,
  },
  watchtower: Object.fromEntries(
    [
      "phase",
      "indexedBlock",
      "observedBatches",
      "leaves",
      "matched",
      "replayed",
      "unavailable",
      "finalizedDifferences",
      "reconstructedFromCalldata",
      "lastCompletedAt",
    ].map((key) => [key, tower[key]]),
  ),
};
async function counters(block) {
  const counts = await Promise.all([
    at(dep.executor, "FhishExecutor", "seq", [], block),
    at(dep.settlement, "FhishSettlement", "batchCount", [], block),
    at(dep.oracle, "FhishDecryptionOracle", "requestCount", [], block),
    at(dep.committee, "FhishCommittee", "size", [], block),
    at(dep.committee, "FhishCommittee", "threshold", [], block),
    at(dep.score, "EncryptedScore", "threshold", [], block),
    at(dep.mandate, "SpendMandate", "token", [], block),
  ]);
  return Object.fromEntries(
    [
      "operations",
      "postedBatches",
      "publicRequests",
      "committeeSize",
      "quorum",
      "scoreThreshold",
      "mandateToken",
    ].map((key, i) => [key, String(counts[i])]),
  );
}
output.historicalCounters = await counters(BigInt(snapshot.head));
for (const [key, value] of Object.entries(output.historicalCounters)) {
  assert.equal(value.toLowerCase(), String(snapshot.contractReads[key]).toLowerCase());
}
output.historicalBlock = snapshot.head;
output.currentCounters = await counters(head);
output.score = [];
for (const previous of snapshot.decisions) {
  const [, handle, , decided, approved] = await at(dep.score, "EncryptedScore", "applications", [
    BigInt(previous.id),
  ]);
  assert.equal(handle, previous.scoreHandle);
  assert.equal(decided, previous.decided);
  assert.equal(approved, previous.approved);
  output.score.push({ id: previous.id, handle, decided, approved });
}

// Check address encodings, deployed code and account identities against public state.
const contracts = {
  ...dep.txs,
  LegacyPay: json("deployments/diana-original.json").txs.ConfidentialQOR,
  CompatRuntime: dep.compat.CompatRuntime,
  ERC7984MintableBurnable: dep.compat.ERC7984MintableBurnable,
  DecisionGate: {
    address: gate.gate,
    hash: gate.deployment,
    block: Number(gate.deploymentBlock),
    runtimeCodeHash: gate.runtimeHash,
  },
};
const round = proof("apps-browser-diana").runs[0].view.round;
contracts.AuctionRound1 = { address: round.auction, hash: round.txs.deploy };
output.contracts = [];
for (const [name, record] of Object.entries(contracts).filter(([, r]) => r.address)) {
  const receipt = await pub.getTransactionReceipt({ hash: record.hash });
  assert.equal(receipt.status, "success");
  assert.equal(receipt.contractAddress.toLowerCase(), record.address.toLowerCase());
  if (record.block) assert.equal(Number(receipt.blockNumber), record.block);
  const code = await pub.getCode({ address: record.address, blockNumber: head });
  assert.ok(code && code !== "0x", name);
  const runtimeHash = keccak256(code);
  if (record.runtimeCodeHash) assert.equal(runtimeHash, record.runtimeCodeHash);
  output.contracts.push({
    name,
    address: record.address,
    qor1: hexToBech32(record.address),
    deployment: record.hash,
    height: receipt.blockNumber,
    bytes: size(code),
    runtimeHash,
  });
}
const accounts = Object.fromEntries(
  Object.entries(json("deployments/diana-accounts.json")).map(([name, r]) => [name, r.evm]),
);
accounts.challenger = dep.automatedChallenger.address;
accounts.refill = service.refill.wallet;
const appRoles = { house: "appSponsor", bidder1: "demoBidder1", bidder2: "demoBidder2", taker: "demoTaker" };
for (const [role, wallet] of Object.entries(health.apps.wallets)) {
  assert.equal(wallet.address.toLowerCase(), accounts[appRoles[role]].toLowerCase(), role);
}
output.services.demo.walletRoles = appRoles;
output.accounts = [];
for (const [role, address] of Object.entries(accounts)) {
  const qor1 = hexToBech32(address);
  const { account } = await get(rest + "/cosmos/auth/v1beta1/accounts/" + qor1);
  assert.equal(account.address ?? account.base_account?.address, qor1, role);
  output.accounts.push({ role, address, qor1 });
}
const known = new Set([...output.contracts, ...output.accounts].map((row) => row.address.toLowerCase()));
for (const document of ["README.md", "HACKATHON_SUBMISSION_FORM.md"]) {
  const table = fs.readFileSync(document, "utf8");
  for (const row of table.matchAll(/`(0x[\da-f]{40})` \| \[`(qor1[a-z\d]+)`\]/gi)) {
    assert.ok(known.has(row[1].toLowerCase()), row[1]);
    assert.equal(hexToBech32(row[1]), row[2]);
  }
}

output.kem = [];
for (const key of proof("qoreseal-native-registry").registrations) {
  const [{ key: live, found }, mined] = await Promise.all([get(key.queryUrl), get(key.txUrl)]);
  const msg = mined.tx.body.messages[0];
  assert.ok(found);
  assert.equal(msg["@type"], "/qorechain.pqc.v1.MsgRegisterKEMKey");
  assert.equal(msg.sender, key.qor1);
  assert.equal(mined.tx_response.code, 0);
  assert.equal(live.public_key, msg.public_key);
  assert.equal(live.algorithm_name, "mlkem1024");
  const bytes = Buffer.from(live.public_key, "base64");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(sha256, key.mlkemSha256);
  assert.equal(bytes.length, 1568);
  assert.equal(live.registered_height, key.registeredHeight);
  if (key.nodeStatus) assert.equal((await get(key.nodeStatus.url)).kemPublicKeyHash, key.mlkemKeccak256);
  assert.ok(
    mined.tx_response.events.some(
      (e) =>
        e.type === "pqc_hybrid_verify" &&
        e.attributes.some((a) => a.key === "status" && a.value === "verified"),
    ),
  );
  output.kem.push({
    role: key.role,
    qor1: key.qor1,
    registeredHeight: live.registered_height,
    bytes: bytes.length,
    sha256,
    hybridStatus: "verified",
    tx: key.txHash,
  });
}

const ids = new Set(snapshot.transactions.map((t) => t.explorer.split("/tx/")[1].split("?")[0]));
const namedDocs = [
  "README.md",
  "TESTING.md",
  "HACKATHON_SUBMISSION_FORM.md",
  "AI_USAGE.md",
  "docs/CLAIMS.md",
  ...fs
    .readdirSync("docs/use-cases")
    .filter((p) => p.endsWith(".md"))
    .map((p) => "docs/use-cases/" + p),
];
// Include links in the submitted-era documents even after the reader-facing copy changes.
const submittedRevision = "c6e48b757f16a21d40a99c7f86ad2159f12bc38e";
async function submittedCopy(doc) {
  try {
    return execFileSync("git", ["show", submittedRevision + ":" + doc], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    // Shallow clones and source archives may not contain the submission-era commit.
    const url =
      "https://raw.githubusercontent.com/nickthelegend/fhish-qorechain/" + submittedRevision + "/" + doc;
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    assert.ok(response.ok, url + " HTTP " + response.status);
    return response.text();
  }
}
const copies = [
  ...namedDocs.map((doc) => fs.readFileSync(doc, "utf8")),
  ...(await Promise.all(namedDocs.map(submittedCopy))),
];
for (const copy of copies) {
  for (const match of copy.matchAll(
    /(?:explore\.qore\.network\/tx\/|\/cosmos\/tx\/v1beta1\/txs\/)((?:0x)?[\da-f]{64})/gi,
  ))
    ids.add(match[1]);
}
for (const tx of [...walkthrough.nativeTransactions, ...walkthrough.evmTransactions]) ids.add(tx.hash);
for (const record of Object.values(contracts)) if (record.nativeHash) ids.add(record.nativeHash);
const evm = new Map(),
  native = [];
async function checkReceipt(hash) {
  if (!evm.has(hash)) {
    const r = await pub.getTransactionReceipt({ hash });
    evm.set(hash, {
      hash,
      block: Number(r.blockNumber),
      status: r.status,
      to: r.to,
      gasUsed: String(r.gasUsed),
      feeWei: String(r.gasUsed * r.effectiveGasPrice),
    });
  }
  return evm.get(hash);
}
const registered = new Map(
  walkthrough.nativeTransactions
    .filter((t) => ["registerKEMKey", "registerPQCKeyV2"].includes(t.action))
    .map((t) => [t.hash, t]),
);
output.nativeKeyInventory = [];
for (const id of [...ids].sort()) {
  if (id.startsWith("0x")) {
    await checkReceipt(id);
    continue;
  }
  const { tx_response: r, tx } = await get(rest + "/cosmos/tx/v1beta1/txs/" + id);
  assert.equal(r.txhash, id.toUpperCase());
  if (registered.has(id)) {
    const { action, role } = registered.get(id);
    const signing = action === "registerPQCKeyV2";
    const msg = tx.body.messages[0];
    assert.equal(
      msg["@type"],
      "/qorechain.pqc.v1." + (signing ? "MsgRegisterPQCKeyV2" : "MsgRegisterKEMKey"),
    );
    assert.equal(msg.sender, hexToBech32(accounts[role]));
    const route = "/qorechain/pqc/v1/" + (signing ? "account/" : "kem/") + msg.sender;
    const result = await get(rest + route, head);
    const key = signing ? result.account : result.key;
    assert.ok(result.found);
    assert.equal(key.public_key, msg.public_key);
    assert.equal(key.algorithm_id, signing ? 1 : 2);
    assert.equal(msg.algorithm_id, key.algorithm_id);
    if (signing) assert.ok(key.possession_proven);
    const bytes = Buffer.from(key.public_key, "base64");
    assert.equal(bytes.length, signing ? 2592 : 1568);
    output.nativeKeyInventory.push({
      role,
      kind: signing ? "signing" : "KEM",
      algorithm: key.algorithm_name,
      address: msg.sender,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      tx: id,
      block: Number(r.height),
    });
  }
  const hash = r.events.flatMap((e) => e.attributes).find((a) => a.key === "ethereumTxHash")?.value;
  const row = {
    hash: id,
    block: Number(r.height),
    code: r.code,
    gasUsed: r.gas_used,
    feeCoins: tx.auth_info.fee.amount,
  };
  if (hash) {
    const receipt = await checkReceipt(hash);
    assert.equal(receipt.block, row.block);
    row.evm = hash;
    row.evmStatus = receipt.status;
  }
  native.push(row);
}
for (const previous of walkthrough.evmTransactions) {
  const r = evm.get(previous.hash);
  assert.equal(r.status, previous.status);
  assert.equal(r.block, previous.block);
  assert.equal(r.gasUsed, previous.gasUsed);
  assert.equal(r.feeWei, previous.feeWei);
}
for (const previous of walkthrough.nativeTransactions) {
  const r = native.find((n) => n.hash === previous.hash);
  assert.equal(r.block, previous.block);
  assert.equal(r.gasUsed, previous.gasUsed);
  assert.equal(r.feeCoins.find((coin) => coin.denom === "uqor")?.amount, previous.feeUqor);
  assert.equal(r.code, 0);
}
for (const previous of snapshot.transactions) {
  const r = native.find((n) => previous.explorer.includes(n.hash));
  assert.equal(r.block, previous.height);
  assert.equal(r.code, previous.nativeCode);
  if (previous.evm) assert.equal(r.evmStatus, previous.status);
}
assert.equal(
  output.nativeKeyInventory.filter((key) => key.kind === "signing").length,
  walkthrough.keyRegistration.verifiedPQCAccounts,
);
assert.equal(
  output.nativeKeyInventory.filter((key) => key.kind === "KEM").length,
  walkthrough.keyRegistration.verifiedKEMAccounts,
);
output.nativeReceipts = native;
output.evmReceipts = [...evm.values()];

const batch = proof("rdk-diana").evm;
const posted = await pub.getTransaction({ hash: batch.tx });
const {
  args: [last, handles, digests, pk, sig],
} = decodeFunctionData({ abi: abi("FhishSettlement"), data: posted.input });
const [first, to, acc, root] = await at(dep.settlement, "FhishSettlement", "batches", [67n]);
assert.equal(last, to);
assert.equal(merkleRoot(handles.map((h, i) => leaf(first + BigInt(i), h, digests[i]))), root);
assert.equal(keccak256(pk), dep.coprocessorKeyHash);
assert.equal(posted.from.toLowerCase(), dep.coprocessorAccount.toLowerCase());
const digest = await at(dep.settlement, "FhishSettlement", "batchDigest", [67n, first, to, acc, root]);
const signatureValid = await pub.readContract({
  address: "0x0000000000000000000000000000000000000a01",
  abi: parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]),
  functionName: "pqcVerify",
  args: [pk, sig, digest],
  blockNumber: posted.blockNumber,
});
assert.ok(signatureValid && (await at(dep.settlement, "FhishSettlement", "isFinal", [67n])));
output.batch67 = {
  tx: batch.tx,
  block: posted.blockNumber,
  first,
  to,
  leaves: handles.length,
  root,
  keyBytes: size(pk),
  signatureBytes: size(sig),
  signatureValid,
};

const payRun = proof("signing-stage-pay-diana").runs[0];
const payStep = payRun.steps.find((step) => step.text.includes("broadcasting confidentialTransfer"));
const payTx = new URL(payStep.links[0]).pathname.split("/tx/")[1];
const [payment, receipt] = await Promise.all([
  pub.getTransaction({ hash: payTx }),
  pub.getTransactionReceipt({ hash: payTx }),
]);
const transfer = decodeFunctionData({ abi: abi("ConfidentialQOR"), data: payment.input });
assert.equal(receipt.status, "success");
assert.equal(receipt.to.toLowerCase(), dep.token);
assert.equal(transfer.functionName, "confidentialTransfer");
assert.equal(payment.value, 0n);
const fields = [payment.input, ...receipt.logs.flatMap((log) => [log.data, ...log.topics])].map((hex) =>
  Buffer.from(hex.slice(2), "hex"),
);
const units = payRun.units; // Voluntarily disclosed test input, in micro-QOR.
const matches = [8, 32].map(
  (width) =>
    fields.filter((buf) => buf.includes(Buffer.from(units.toString(16).padStart(width * 2, "0"), "hex")))
      .length,
);
assert.deepEqual(matches, [0, 0]);
output.pay = {
  tx: payTx,
  block: receipt.blockNumber,
  token: receipt.to,
  method: transfer.functionName,
  nativeValueWei: "0",
  recipient: transfer.args[0],
  handle: transfer.args[1],
  attestationBytes: size(transfer.args[2]),
  publicDemoUnits: units,
  fieldsSearched: fields.length,
  matchingFieldsUint64: matches[0],
  matchingFieldsUint256: matches[1],
};

output.paymentInclusions = [];
const originalPayments = snapshot.paymentBatches.map((previous) => {
  const source = proof(previous.report).runs.find((run) => Number(run.batch) === previous.batch);
  assert.ok(source, previous.report + " batch " + previous.batch);
  return { ...source, ...previous };
});
const runs = [
  ...originalPayments,
  ...["settlement-recovery-payment-diana", "pay-refill-dec2-diana"].map((name) => {
    const r = proof(name).runs[0];
    return { ...r, payment: r.paymentTx, privateRequest: r.privateReadTx };
  }),
];
for (const run of runs) {
  const b = await get(api + "/batch/" + run.batch);
  const index = b.leaves.findIndex((l) => l.result === run.resultHandle && l.digest === run.resultDigest);
  assert.ok(index >= 0);
  const hashes = b.leaves.map((l) => leaf(l.seq, l.result, l.digest));
  const onChainRoot = (await at(dep.settlement, "FhishSettlement", "batches", [BigInt(run.batch)]))[3];
  assert.equal(merkleRoot(hashes), onChainRoot);
  const checked = await at(dep.settlement, "FhishSettlement", "verifyResult", [
    BigInt(run.batch),
    BigInt(b.leaves[index].seq),
    run.resultHandle,
    run.resultDigest,
    merkleProof(hashes, index),
  ]);
  const [payment, read] = await Promise.all([
    pub.getTransactionReceipt({ hash: run.payment }),
    pub.getTransactionReceipt({ hash: run.privateRequest }),
  ]);
  assert.ok(checked && payment.status === "success" && read.status === "success");
  const events = parseEventLogs({
    abi: abi("FhishExecutor"),
    eventName: "FheOp",
    logs: payment.logs.filter((log) => log.address.toLowerCase() === dep.executor),
  });
  assert.ok(events.some((event) => event.args.c === run.inputHandle && event.args.a === run.inputDigest));
  assert.ok(events.some((event) => event.args.result === run.resultHandle));
  const requests = parseEventLogs({
    abi: abi("FhishDecryptionOracle"),
    eventName: "UserDecryptionRequested",
    logs: read.logs.filter((log) => log.address.toLowerCase() === dep.oracle),
  });
  const request = requests.find((event) => event.args.handle === run.resultHandle);
  assert.ok(request, run.privateRequest);
  assert.equal(request.args.user.toLowerCase(), read.from.toLowerCase());
  output.paymentInclusions.push({
    batch: run.batch,
    payment: run.payment,
    paymentBlock: payment.blockNumber,
    inputHandle: run.inputHandle,
    inputDigest: run.inputDigest,
    resultHandle: run.resultHandle,
    resultDigest: run.resultDigest,
    read: run.privateRequest,
    requestId: String(request.args.id),
    reader: request.args.user,
    root: onChainRoot,
    verifyResult: checked,
  });
}
const reveal = round.reveal;
const receipt27 = await at(dep.oracle, "FhishDecryptionOracle", "receipts", [BigInt(reveal.requestId)]);
const winner = await at(round.auction, "SealedAuction", "winner");
const deposit = await at(round.auction, "SealedAuction", "deposit");
assert.equal(winner.toLowerCase(), round.winner.toLowerCase());
assert.equal(Number(deposit), round.deposit);
assert.equal(receipt27[0], reveal.handle);
assert.equal(String(receipt27[1]), reveal.winnerIndex);
assert.equal(receipt27[2], reveal.ctDigest);
assert.equal(String(receipt27[3]), reveal.batchId);
assert.equal(
  Number(receipt27[5]),
  reveal.signers.reduce((mask, id) => mask | (1 << id), 0),
);
assert.equal(receipt27[7], reveal.receiptHash);
output.auction = {
  address: round.auction,
  winner,
  depositUnits: Number(deposit),
  requestId: reveal.requestId,
  winnerIndex: Number(receipt27[1]),
  batch: Number(receipt27[3]),
  signerBitmap: Number(receipt27[5]),
  tx: reveal.settledTx,
};
const trade = proof("apps-browser-diana").runs.find((r) => r.flow === "trade").view;
const [maker, taker] = await at(
  trade.trade.otc,
  "ConfidentialOTC",
  "orders",
  [BigInt(trade.trade.order.id)],
  BigInt(trade.trade.order.block),
);
assert.equal(maker.toLowerCase(), trade.address.toLowerCase());
assert.equal(taker.toLowerCase(), trade.trade.taker.address.toLowerCase());
const fill = await pub.getTransaction({ hash: trade.txs.fill });
const fn = decodeFunctionData({ abi: abi("ConfidentialOTC"), data: fill.input });
assert.equal(fn.functionName, "fill");
assert.equal(String(fn.args[0]), trade.trade.order.id);
assert.equal(fill.from.toLowerCase(), taker.toLowerCase());
assert.equal(fill.to, trade.trade.otc);
assert.equal((await checkReceipt(fill.hash)).status, "success");
output.trade = {
  address: fill.to,
  order: trade.trade.order.id,
  maker,
  taker,
  offer: trade.txs.offer,
  offerBlock: trade.trade.order.block,
  fill: fill.hash,
  fillBlock: Number(fill.blockNumber),
};
output.bridgePeers = {};
for (const name of ["BridgeEscrow", "BridgedQOR"]) {
  const peer = await at(dep.useCases[name], name, "peer");
  output.bridgePeers[name] = peer;
}
const nativeHash = createHash("sha256")
  .update(fs.readFileSync("cosmos/artifacts/fhish_native.wasm"))
  .digest("hex");
assert.equal(nativeHash, snapshot.nativeCode.artifactSha256);
async function codeInventory(height) {
  const matches = [];
  let count = 0,
    next = "";
  do {
    const page = await get(
      rest + "/cosmwasm/wasm/v1/code?pagination.limit=100&pagination.key=" + encodeURIComponent(next),
      height,
    );
    count += page.code_infos.length;
    matches.push(
      ...page.code_infos
        .filter((record) => record.data_hash.toLowerCase() === nativeHash)
        .map((record) => record.code_id),
    );
    next = page.pagination.next_key;
  } while (next);
  return { block: Number(height), listed: count, matchingCodeIds: matches };
}
output.nativeCode = {
  artifactSha256: nativeHash,
  historical: await codeInventory(snapshot.head),
  screening: await codeInventory(head),
};
const [rdk, layer] = await Promise.all([
  get(rest + "/qorechain/rdk/v1/params", head),
  get(rest + "/qorechain/multilayer/v1/params", head),
]);
const rollups = await get(rest + "/qorechain/rdk/v1/rollups", head);
output.rdk = {
  minStakeUqor: rdk.params.min_stake_for_rollup,
  minSidechainStakeUqor: layer.params.min_sidechain_stake,
  rollupId: "fhish-diana",
  registered: rollups.rollups.some((record) => record.rollup_id === "fhish-diana"),
};
const query = Buffer.from(JSON.stringify({ receipt: { id: 84 } })).toString("base64");
output.nativeReceipt84 = (
  await get(rest + "/cosmwasm/wasm/v1/contract/" + gate.receiptBook + "/smart/" + encodeURIComponent(query))
).data;
assert.deepEqual(output.nativeReceipt84, gate.nativeReceipt);
const proposal = (await get(rest + "/cosmos/gov/v1/proposals/62")).proposal;
assert.equal(proposal.status, snapshot.proposal62.status);
assert.deepEqual(proposal.final_tally_result, snapshot.proposal62.finalTally);
output.proposal62 = {
  status: proposal.status,
  finalTally: proposal.final_tally_result,
  votingEndTime: proposal.voting_end_time,
};
console.log(JSON.stringify(output, (_, v) => (typeof v === "bigint" ? Number(v) : v), 2));
