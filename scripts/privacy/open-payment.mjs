// MIT · Copyright (c) 2026 Nivesh Gajengi
// Request Bob's own freshly finalized self-transfer balance and compare it with his prior known opening.
import fs from "node:fs";
import assert from "node:assert/strict";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { abi, clients } from "../../packages/node/src/lib.mjs";
import { events } from "../../packages/node/src/usecases/index.mjs";
import { currentService } from "./current-service.mjs";
import { read, viem } from "./common.mjs";
import { scanner } from "./scan.mjs";
const [paymentFile, checkpoint] = process.argv.slice(2),
  p = read(paymentFile),
  d = read("deployments/diana.json");
const { pub, account, wallet } = clients("diana", accountKeys("diana").bob), s = scanner();
assert.equal(await pub.getChainId(), d.chainId);
assert.equal(account.address, p.actor);
const pre = await pub.readContract({
  address: d.token,
  abi: abi("ConfidentialQOR"),
  functionName: "balanceOf",
  args: [p.actor],
  blockNumber: BigInt(p.block - 1),
});
let prior = read("docs/proof/privacy-audit-diana.json").clientPlaintextFiles.find((x) => x.handle === pre);
if (!prior || typeof prior.knownValue !== "string") {
  const userEvent = abi("FhishDecryptionOracle").find((e) => e.name === "UserDecryptionRequested");
  const logs = await pub.getLogs({
    address: d.oracle,
    event: userEvent,
    args: { handle: pre, user: p.actor },
    fromBlock: BigInt(d.deployedAt),
    toBlock: BigInt(p.block - 1),
  });
  const previous = logs.at(-1);
  assert.ok(previous, "Bob needs an authorized prior read of the pre-transfer balance");
  const gateway = process.env.FHISH_PRIVACY_DIANA_RELAYER ?? "http://127.0.0.1:8820";
  const claim = await fetch(gateway + "/handle/" + pre).then((r) => r.json());
  assert.ok(claim.postedDigest);
  await currentService(
    { handle: pre, tx: previous.transactionHash, digest: claim.postedDigest },
    (knownValue) => {
      prior = { handle: pre, requestTx: previous.transactionHash, knownValue };
    },
  );
}
const app = {
  address: d.oracle,
  abi: abi("FhishDecryptionOracle"),
  functionName: "requestUserDecryption",
  args: [p.outputHandle],
};
await assert.rejects(pub.simulateContract({ ...app, account: d.roles.agent }), /NotAllowed/);
const gateway = process.env.FHISH_PRIVACY_DIANA_RELAYER ?? "http://127.0.0.1:8820";
assert.equal(
  (await fetch(gateway + "/status", { signal: AbortSignal.timeout(2500) }).then((r) => r.json())).executor
    .toLowerCase(),
  d.executor.toLowerCase(),
);
let record;
if (fs.existsSync(checkpoint)) record = read(checkpoint);
else {
  const addr = read("deployments/diana-accounts.json").user_bob.qor1;
  const window = await fetch("https://api-testnet.qore.host/qorechain/pqc/v1/evm_window/" + addr).then((r) =>
    r.json()
  );
  assert.ok(
    window.live && Number(window.remaining_txs) > 0 &&
      window.allowed_targets.includes(d.oracle.toLowerCase()),
  );
  const nonce = await pub.getTransactionCount({ address: p.actor, blockTag: "latest" });
  assert.equal(nonce, await pub.getTransactionCount({ address: p.actor, blockTag: "pending" }));
  const gasPrice = await pub.getGasPrice();
  assert.ok(gasPrice <= 150000000000n);
  const gas = (await pub.estimateContractGas({ ...app, account, gasPrice })) * 115n / 100n + 5000n;
  const signed = await account.signTransaction({
    chainId: d.chainId,
    to: d.oracle,
    type: "legacy",
    nonce,
    gasPrice,
    gas,
    value: 0n,
    data: viem.encodeFunctionData(app),
  });
  record = {
    payment: p.tx,
    outputHandle: p.outputHandle,
    previousHandle: pre,
    previousRequest: prior.requestTx,
    requestTx: viem.keccak256(signed),
  };
  fs.writeFileSync(checkpoint, JSON.stringify(record), { flag: "wx", mode: 0o600 });
  assert.equal(await wallet.sendRawTransaction({ serializedTransaction: signed }), record.requestTx);
}
assert.equal(record.payment, p.tx);
const rc = await pub.waitForTransactionReceipt({ hash: record.requestTx });
assert.equal(rc.status, "success");
const request = events(rc, "FhishDecryptionOracle", d.oracle, "UserDecryptionRequested")[0];
assert.equal(request.handle, p.outputHandle);
assert.equal(request.user, p.actor);
const tx = await pub.getTransaction({ hash: record.requestTx });
s.scan("read request transaction", record.requestTx, tx);
s.scan("read request calldata bytes", record.requestTx, Buffer.from(tx.input.slice(2), "hex"));
s.scan("read request receipt", record.requestTx, rc);
const observed = await currentService({
  tx: record.requestTx,
  handle: p.outputHandle,
  value: prior.knownValue,
  digest: p.finalResults.find((x) => x.handle === p.outputHandle).digest,
});
Object.assign(record, {
  requestBlock: Number(rc.blockNumber),
  requestBlockHash: rc.blockHash,
  unauthorizedCallerRefused: true,
  observed,
  scan: s.result(),
});
fs.writeFileSync(checkpoint + ".tmp", JSON.stringify(record));
fs.renameSync(checkpoint + ".tmp", checkpoint);
console.log("Verified authorized opening of the mined self-transfer output", record.requestTx);
