// Read a finalized Diana batch directly from its EVM contract. With --publish,
// post its DA bytes and settle it atomically on the Fhish-owned native rollup.
import assert from "node:assert/strict";
import { ECDH } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  anchorSignBytesForBatch,
  createRdkClient,
  createRdkRegistry,
  createRollupMsg,
  decodeWireBytes,
  hexToBech32,
  isRestNotFound,
  postedDataHash,
} from "@qorechain/rdk";
import { mldsa87 } from "@qorechain/pqc";
import { decodeFunctionData, hexToBytes, keccak256, toHex } from "viem";
import { abi, clients, loadDeployment, mldsaKeys, readSecret, ROOT } from "./lib.mjs";
import { prepareBatch, rollup, settlementMessage } from "./rdk-batch.mjs";

const [idText, indexText = "0", flag] = process.argv.slice(2);
if (
  !/^\d+$/.test(idText) ||
  !/^\d+$/.test(indexText) ||
  (flag && !["--publish", "--create", "--simulate"].includes(flag))
)
  throw Error(
    "Usage: node packages/node/src/rdk-diana.mjs EVM_BATCH NATIVE_INDEX [--simulate|--create|--publish]",
  );
const id = BigInt(idText),
  batchIndex = BigInt(indexText);
const rest = "https://api-testnet.qore.host",
  rpc = "https://rpc-testnet.qore.host";
const rdk = createRdkClient({ network: "testnet", endpoints: { rest, rpc } });
const dep = loadDeployment("diana"),
  { pub } = clients("diana");
assert.equal(await pub.getChainId(), 9800);
const contract = { address: dep.settlement, abi: abi("FhishSettlement") };
const read = (functionName, args) => pub.readContract({ ...contract, functionName, args });
if (!(await read("isFinal", [id])))
  throw Error("Fhish batch is missing, challenged, invalid or awaiting finality");
const [first, last, opsAcc, root, height] = await read("batches", [id]);
const [posted] = await pub.getLogs({
  address: dep.settlement,
  event: contract.abi.find((e) => e.name === "BatchPosted"),
  args: { batchId: id },
  fromBlock: height,
  toBlock: height,
  strict: true,
});
const tx = await pub.getTransaction({ hash: posted.transactionHash });
const decoded = decodeFunctionData({ abi: contract.abi, data: tx.input });
assert.equal(decoded.functionName, "postBatch");
assert.equal(tx.from.toLowerCase(), dep.coprocessorAccount.toLowerCase());
const [to, results, digests, pk, sig] = decoded.args;
assert.equal(last, to);
assert.equal(BigInt(results.length), last - first + 1n);
const prepared = prepareBatch(dep, id, first, results, digests);
assert.equal(prepared.root, root);
assert.equal(keccak256(pk), dep.coprocessorKeyHash);
const digest = await read("batchDigest", [id, first, last, opsAcc, root]);
assert.ok(mldsa87.verify(hexToBytes(pk), hexToBytes(digest), hexToBytes(sig)));
const poster = prepared.post.value.poster,
  rid = rollup.rollupId;
const params = await rdk.params();
if (prepared.post.value.data.length > params.maxPostedDataBytes)
  throw Error("Batch exceeds Diana's native post size limit");
async function optional(read) {
  try {
    return await read();
  } catch (err) {
    if (!isRestNotFound(err)) throw err;
  }
}
const [native, balanceResponse] = await Promise.all([
  optional(() => rdk.rest.getRollup(rid)),
  fetch(rest + "/cosmos/bank/v1beta1/balances/" + poster + "/by_denom?denom=uqor"),
]);
if (!balanceResponse.ok) throw Error("Could not read operator balance");
const balance = (await balanceResponse.json()).balance.amount;
const registry = createRdkRegistry();
const report = {
  chainId: "qorechain-diana",
  evm: {
    settlement: dep.settlement,
    batchId: idText,
    block: String(height),
    tx: tx.hash,
    sender: tx.from,
    fromSeq: String(first),
    toSeq: String(last),
    results,
    digests,
    root,
    signingDigest: digest,
    publicKeyHash: keccak256(pk),
    signatureVerified: true,
    final: true,
  },
  native: {
    rollupId: rid,
    profile: rollup.profile,
    poster,
    batchIndex: indexText,
    dataHash: prepared.dataHash,
    payloadBytes: prepared.post.value.data.length,
    postType: prepared.post.typeUrl,
    submitType: settlementMessage(prepared, { batchIndex }).typeUrl,
    postMessageSha256: toHex(postedDataHash(registry.encode(prepared.post))),
    operatorBalanceUqor: balance,
    minStakeUqor: params.minStakeForRollup,
    rollupExists: Boolean(native),
  },
};
async function nativeSigner() {
  const { accountKeys } = await import("./deploy.mjs");
  const { connectNative } = await import("../../../cosmos/transport.mjs");
  const privateKey = accountKeys("diana").coprocessor;
  const { account } = clients("diana", privateKey);
  assert.equal(hexToBech32(account.address), poster);
  const pqc = mldsaKeys(readSecret(path.join(ROOT, ".data/diana/keys/coprocessor.mldsa.seed")));
  assert.equal(keccak256(toHex(pqc.publicKey)), dep.coprocessorKeyHash);
  const publicKey =
    "0x" + ECDH.convertKey(account.publicKey.slice(2), "secp256k1", "hex", "hex", "compressed");
  const signing = await connectNative({
    rest,
    rpc,
    chainId: "qorechain-diana",
    registry,
    signBytesVersion: "v2",
    simulationGas: 1000000,
    account: { cosmos: poster, privateKey, pqc, publicKey },
  });
  return { signing, pqc };
}

if (!native) {
  report.native.status = "BLOCKED: Fhish rollup requires creation stake and fees";
  if (flag === "--simulate") {
    const { signing } = await nativeSigner();
    try {
      await signing.transact([prepared.post, settlementMessage(prepared, { batchIndex })], {
        simulateOnly: true,
      });
      throw Error("Unexpected successful simulation for an unregistered rollup");
    } catch (err) {
      if (!/rollup.*(not found|does not exist|unknown)|unknown rollup/i.test(err.message)) throw err;
      report.native.simulationRefusal = err.message;
    } finally {
      signing.close();
    }
  }
  if (flag === "--create" && BigInt(balance) > BigInt(params.minStakeForRollup)) {
    const { signing } = await nativeSigner();
    const msg = createRollupMsg({
      creator: poster,
      rollupId: rid,
      profile: rollup.profile,
      vmType: rollup.vmType,
      stakeAmount: params.minStakeForRollup,
    });
    try {
      const receipt = await signing.transact([msg]);
      assert.equal(receipt.code, 0, "Native rollup creation failed: " + receipt.transactionHash);
      assert.equal((await rdk.rest.getRollup(rid)).creator, poster);
      Object.assign(report.native, {
        status: "Created",
        rollupExists: true,
        creationTx: receipt.transactionHash,
      });
    } finally {
      signing.close();
    }
  }
  console.log(JSON.stringify(report, null, 2));
  if ((flag === "--publish" || flag === "--create") && !report.native.rollupExists) process.exitCode = 2;
} else {
  assert.equal(native.creator, poster);
  assert.equal(native.profile, rollup.profile);
  assert.equal(native.daBackend, "native");
  assert.equal(native.status, "active");
  assert.equal(native.sequencing, "", "This publisher requires a sequencer-only inbox");
  const matches = (b) =>
    toHex(decodeWireBytes(b.dataHash)) === prepared.dataHash &&
    toHex(decodeWireBytes(b.stateRoot)) === root &&
    b.txCount === results.length;
  async function readPublication(batch) {
    assert.ok(matches(batch), "Native index contains a different batch");
    const rows = await rdk.rest.searchTxs(
      `tx.height=${batch.submittedAt} AND rdk_data_posted.rollup_id='${rid}'`,
    );
    for (const row of rows) {
      const messages = row.tx?.body?.messages ?? [];
      const post = messages.find(
        (m) => m["@type"] === prepared.post.typeUrl && m.rollup_id === rid && m.poster === poster,
      );
      const submit = messages.find(
        (m) =>
          m["@type"] === report.native.submitType &&
          m.rollup_id === rid &&
          BigInt(m.batch_index ?? 0) === batchIndex,
      );
      if (Number(row.code) !== 0 || !post || !submit) continue;
      assert.equal(
        toHex(Buffer.from(post.data, "base64")),
        toHex(prepared.post.value.data),
        "Committed DA bytes differ",
      );
      return {
        tx: row.txhash,
        explorer: "https://explore.qore.network/tx/" + row.txhash,
        payloadVerified: true,
      };
    }
    throw Error(
      "Native batch exists but its atomic DA transaction could not be verified at height " +
        batch.submittedAt,
    );
  }
  const existing = await optional(() => rdk.rest.getBatch(rid, batchIndex));
  if (existing) {
    Object.assign(report.native, await readPublication(existing));
    report.native.status = "Already published";
  } else {
    const previous = await optional(() => rdk.rest.getLatestBatch(rid));
    assert.equal(batchIndex, previous ? BigInt(previous.batchIndex) + 1n : 0n, "Unexpected native index");
    report.native.status = "Ready for publication";
    if (flag === "--publish" || flag === "--simulate") {
      const { signing, pqc } = await nativeSigner();
      try {
        const anchorBytes = native.layerId && anchorSignBytesForBatch({
          chainId:"qorechain-diana",layerId:native.layerId,batchIndex,stateRoot:root,txCount:results.length,
        });
        const archived = id === 67n && batchIndex === 0n && JSON.parse(fs.readFileSync(
          new URL("../../../docs/proof/rdk-67-native-calldata.json",import.meta.url)));
        let anchorSignature;
        if (archived) {
          assert.equal(archived.layerId,native.layerId);
          const message = archived.messages[1];
          anchorSignature = registry.decode({typeUrl:message.typeUrl,value:hexToBytes(message.protobufHex)}).anchorSignature;
          assert.ok(mldsa87.verify(pqc.publicKey,anchorBytes,anchorSignature));
        } else if (anchorBytes) anchorSignature = mldsa87.sign(pqc.secretKey,anchorBytes);
        const submit = settlementMessage(prepared, {batchIndex,anchorSignature,
          prevStateRoot:previous && decodeWireBytes(previous.stateRoot)});
        if (archived) {
          assert.equal(toHex(registry.encode(prepared.post)),archived.messages[0].protobufHex);
          assert.equal(toHex(registry.encode(submit)),archived.messages[1].protobufHex);
        }
        if (flag === "--simulate") {
          report.native.simulation = await signing.transact([prepared.post, submit], { simulateOnly: true });
        } else {
          const receipt = await signing.transact([prepared.post, submit]);
          assert.equal(receipt.code, 0, "Native publication failed: " + receipt.transactionHash);
          report.native.tx = receipt.transactionHash;
          const confirmed = await readPublication(await rdk.rest.getBatch(rid, batchIndex));
          assert.equal(confirmed.tx, receipt.transactionHash);
          Object.assign(report.native, confirmed);
          report.native.status = "Published";
        }
      } finally {
        signing.close();
      }
    }
  }
  console.log(JSON.stringify(report, null, 2));
}
