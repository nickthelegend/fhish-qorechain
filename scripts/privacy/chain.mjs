// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { abi, leaf, merkleRoot, OPS } from "../../packages/node/src/lib.mjs";
import { batch, contracts, flip, json, quantity, rpcCall, viem, wasm } from "./common.mjs";
import { storage } from "./storage.mjs";

const {
  decodeFunctionData,
  decodeEventLog,
  decodeAbiParameters,
  encodeFunctionData,
  encodeAbiParameters,
  keccak256,
  parseAbi,
} = viem;
const verifyAbi = parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]);
const precompile = "0x0000000000000000000000000000000000000a01";
const types = (list) => list.map((type) => ({ type }));
const digest = (domain, chain, address, fields, values) =>
  keccak256(
    encodeAbiParameters(types(["string", "uint256", "address", ...fields]), [
      domain,
      BigInt(chain),
      address,
      ...values,
    ]),
  );
const asWord = (n) => viem.toHex(n, { size: 32 });
const buffers = (x) =>
  Array.isArray(x)
    ? x.flatMap(buffers)
    : x && typeof x === "object"
    ? Object.values(x).flatMap(buffers)
    : typeof x === "string" && x.startsWith("0x")
    ? [x]
    : [];

export async function collect(rpc, dep, end, all = false) {
  const start = dep.deployedAt, targets = contracts(dep);
  const manifest = new Set(Object.values(dep.txs ?? {}).map((x) => x.hash?.toLowerCase()).filter(Boolean));
  const logs = [];
  for (let n = start; n <= end; n += 80) {
    logs.push(
      ...await rpcCall(rpc, "eth_getLogs", {
        fromBlock: quantity(n),
        toBlock: quantity(Math.min(n + 79, end)),
        address: Object.keys(targets),
      }),
    );
  }
  const emitted = new Set(logs.map((l) => l.transactionHash.toLowerCase()));
  const txs = [];
  for (let low = start; low <= end; low += 40) {
    const blocks = await batch(
      rpc,
      Array.from(
        { length: Math.min(40, end - low + 1) },
        (_, i) => ["eth_getBlockByNumber", [quantity(low + i), true]],
      ),
    );
    blocks.forEach((b, i) => {
      assert.equal(Number(BigInt(b.number)), low + i);
      for (const t of b.transactions) {
        if (
          all || targets[t.to?.toLowerCase()] || manifest.has(t.hash.toLowerCase()) ||
          emitted.has(t.hash.toLowerCase())
        ) txs.push(t);
      }
    });
  }
  const rcs = await batch(rpc, txs.map((t) => ["eth_getTransactionReceipt", [t.hash]]), 15);
  rcs.forEach((r, i) => {
    assert.equal(r?.transactionHash, txs[i].hash);
    assert.equal(r.blockHash, txs[i].blockHash);
  });
  const filtered = rcs.flatMap((r) => r.logs.filter((l) => targets[l.address.toLowerCase()]));
  const identity = (l) => [l.transactionHash, BigInt(l.logIndex)].join("/");
  assert.deepEqual(
    filtered.map(identity).sort(),
    logs.map(identity).sort(),
    "receipt logs disagree with independent eth_getLogs",
  );
  return { txs, rcs, headHash: (await rpcCall(rpc, "eth_getBlockByNumber", quantity(end), false)).hash };
}

export async function auditChain({ rpc, dep, end, chainData, s, ctDir }) {
  const { txs, rcs, headHash } = chainData,
    map = contracts(dep),
    report = {
      chainId: dep.chainId,
      from: dep.deployedAt,
      to: end,
      headHash,
      transactions: txs.length,
      receipts: rcs.length,
      events: 0,
      reverted: 0,
      methods: {},
      operations: {},
      publicOpenings: [],
      publicConstants: {},
      batches: [],
      issues: [],
    };
  const evs = [], sigTests = [], ops = [], leaves = new Map(), authorizations = [], deliveries = new Map();
  const expected = [], keys = new Map();
  const tag = quantity(end);
  const readAt = (
    name,
    address,
    fn,
    args = [],
  ) => ["eth_call", [
    { to: address, data: encodeFunctionData({ abi: abi(name), functionName: fn, args }) },
    tag,
  ]];
  if (dep.committee) {
    const got = await batch(rpc, [
      readAt("FhishExecutor", dep.executor, "coprocessorKeyHash"),
      ...[0n, 1n, 2n].map((n) => readAt("FhishCommittee", dep.committee, "nodeKeyHash", [n])),
    ]);
    ["coprocessor", 0, 1, 2].forEach((k, i) => keys.set(k, got[i]));
    assert.equal(keys.get("coprocessor").toLowerCase(), dep.coprocessorKeyHash.toLowerCase());
  }
  function signature(kind, tx, pk, sig, d, key) {
    assert.equal((pk.length - 2) / 2, 2592);
    assert.equal((sig.length - 2) / 2, 4627);
    if (key !== undefined) assert.equal(keccak256(pk), keys.get(key));
    sigTests.push({ kind, tx, pk, sig, d });
  }
  for (const [i, t] of txs.entries()) {
    const r = rcs[i], ref = t.hash;
    s.scan("transaction", ref, t);
    s.scan("calldata bytes", ref, Buffer.from(t.input.slice(2), "hex"));
    s.scan("receipt", ref, r);
    if (BigInt(r.status) === 0n) report.reverted++;
    let decoded;
    if (map[t.to?.toLowerCase()] && t.input.length >= 10) {
      const interfaceAbi = abi(map[t.to.toLowerCase()]);
      decoded = decodeFunctionData({ abi: interfaceAbi, data: t.input });
      assert.equal(
        encodeFunctionData({ abi: interfaceAbi, ...decoded }),
        t.input,
        "noncanonical calldata " + ref,
      );
      report.canonicalCalldata = (report.canonicalCalldata ?? 0) + 1;
    }
    const method = decoded?.functionName ?? (t.to ? "transfer" : "constructor");
    report.methods[method] = (report.methods[method] ?? 0) + 1;
    const args = decoded?.args ?? [];
    const events = [];
    for (const l of r.logs) {
      ++report.events;
      s.scan("event", ref, l);
      for (const h of [...l.topics, l.data]) s.scan("event bytes", ref, Buffer.from(h.slice(2), "hex"));
      if (map[l.address.toLowerCase()]) {
        const e = {
          ...decodeEventLog({ abi: abi(map[l.address.toLowerCase()]), ...l }),
          address: l.address.toLowerCase(),
          tx: ref,
        };
        events.push(e);
        evs.push(e);
      }
    }
    const event = (n) => events.find((e) => e.eventName === n)?.args;
    const bound = (domain, address, fields, v) => digest(domain, dep.chainId, address, fields, v);
    for (const { eventName, args: a, address } of events) {
      if (address !== dep.executor?.toLowerCase() || eventName !== "FheOp") continue;
      const name = OPS[a.op];
      assert.ok(name);
      assert.equal(a.result.slice(-2), "01");
      const ty = parseInt(a.result.slice(-4, -2), 16);
      assert.ok([0, 5].includes(ty));
      report.operations[name] = (report.operations[name] ?? 0) + 1;
      ops.push({ seq: Number(a.seq), result: a.result, ty });
      if (name === "trivial" || name === "mulscalar") {
        const value = String(BigInt(name === "trivial" ? a.a : a.b));
        report.publicConstants[value] = (report.publicConstants[value] ?? 0) + 1;
      }
      if (name === "input") {
        const proof = buffers(args).find((h) => h.length > 14000 && h.slice(0, 66) === a.a);
        assert.ok(proof, "no input proof for " + ref);
        const [ct, pk, sig] = decodeAbiParameters(types(["bytes32", "bytes", "bytes"]), proof);
        const user = "0x" + a.b.slice(-40);
        const d = bound("FHISH_INPUT_V1", address, ["bytes32", "bytes32", "address", "address"], [
          a.c,
          ct,
          user,
          a.caller,
        ]);
        signature("input", ref, pk, sig, d, "coprocessor");
      }
    }
    if (event("UserDecryptionRequested")) {
      authorizations.push({ id: String(event("UserDecryptionRequested").id), tx: ref });
    }
    if (BigInt(r.status) === 0n) continue;
    if (method === "postBatch") {
      const a = event("BatchPosted"), b = event("BatchLeaves");
      assert.deepEqual(args[1], b.results);
      assert.deepEqual(args[2], b.digests);
      const root = merkleRoot(b.results.map((h, i) => leaf(a.fromSeq + BigInt(i), h, b.digests[i])));
      assert.equal(root, a.resultsRoot);
      const d = bound("FHISH_BATCH_V1", t.to, ["uint256", "uint64", "uint64", "bytes32", "bytes32"], [
        a.batchId,
        a.fromSeq,
        a.toSeq,
        a.opsAcc,
        root,
      ]);
      signature("batch", ref, args[3], args[4], d, "coprocessor");
      report.batches.push({
        id: Number(a.batchId),
        from: Number(a.fromSeq),
        to: Number(a.toSeq),
        root,
        tx: ref,
      });
      for (const [i, h] of b.results.entries()) {
        leaves.set(Number(a.fromSeq) + i, { h, d: b.digests[i], id: Number(a.batchId) });
      }
    }
    if (method === "resolve" || method === "fulfill") {
      const isPublic = method === "fulfill", a = event(isPublic ? "DecryptionSettled" : "ChallengeResolved");
      const d = isPublic
        ? bound("FHISH_DECRYPT_V1", t.to, ["uint256", "bytes32", "bytes32", "uint64"], [
          args[0],
          a.handle,
          args[2],
          args[1],
        ])
        : (await batch(rpc, [readAt("FhishSettlement", t.to, "verdictDigest", args.slice(0, 3))]))[0];
      const [nodes, pks, sigs] = args.slice(-3);
      assert.ok(new Set(nodes).size >= 2);
      for (const [i, n] of nodes.entries()) {
        signature(isPublic ? "public opening" : "verdict", ref, pks[i], sigs[i], d, n);
      }
      if (isPublic) {
        const request = evs.find((e) =>
          e.eventName === "DecryptionRequested" && e.args.id === args[0] && e.args.handle === a.handle
        );
        assert.ok(request, "public result must have a matching request");
        const contract = map[request.args.requester.toLowerCase()];
        const reason = {
          ConfidentialQOR: "native payout",
          FhishToken: "converter payout",
          EncryptedScore: "credit decision",
          SalaryBandScore: "credit or salary-band decision",
          SealedAuction: "winner index",
          SecretTally: "closing yes count",
        }[contract];
        assert.ok(reason, "unclassified public reveal for " + contract);
        report.publicOpenings.push({
          id: String(args[0]),
          handle: a.handle,
          requester: request.args.requester,
          contract,
          reason,
          plaintext: String(args[1]),
          signers: String(a.signers),
          tx: ref,
        });
      }
    }
    if (method === "deliver") {
      const d = (await batch(rpc, [readAt("BridgeEndpoint", t.to, "messageDigest", args.slice(0, 3))]))[0];
      const witness = (await batch(rpc, [readAt("BridgeEndpoint", t.to, "witnessKeyHash")]))[0];
      assert.equal(keccak256(args[3]), witness);
      signature("bridge witness", ref, args[3], args[4], d);
    }
    if (method === "confirmDelivery") {
      for (const e of args[1]) {
        signature(
          "envelope receipt",
          ref,
          e.publicKey,
          e.signature,
          bound("FHISH_USERDEC_V1", t.to, ["uint256", "bytes32"], [args[0], e.envelopeHash]),
          e.node,
        );
      }
      deliveries.set(String(args[0]), ref);
    }
    if (method === "register") {
      signature(
        "recipient registration",
        ref,
        args[2],
        args[3],
        bound("FHISH_SEALKEY_V1", t.to, ["address", "bytes32", "bytes32"], [
          t.from,
          keccak256(args[0]),
          args[1],
        ]),
      );
    }
  }
  report.privateRequests = authorizations.length;
  report.confirmedDeliveries = deliveries.size;
  const masks = await batch(
    rpc,
    authorizations.map((x) => readAt("FhishDecryptionOracle", dep.oracle, "deliverySigners", [BigInt(x.id)])),
  );
  for (const [i, a] of authorizations.entries()) assert.equal(BigInt(masks[i]) !== 0n, deliveries.has(a.id));
  report.exampleUnconfirmed = authorizations.find((x) => !deliveries.has(x.id));
  for (const t of sigTests) {
    const call = (d) => ["eth_call", [{
      to: precompile,
      data: encodeFunctionData({ abi: verifyAbi, functionName: "pqcVerify", args: [t.pk, t.sig, d] }),
    }, tag]];
    expected.push([t.kind, true, call(t.d)], [t.kind, false, call(flip(t.d))]);
  }
  const verified = await batch(rpc, expected.map((x) => x[2]), 2);
  report.pqc = {};
  for (const [i, [kind, want]] of expected.entries()) {
    const g = report.pqc[kind] ??= { accepted: 0, tamperedRejected: 0, unexpected: 0 };
    if (verified[i] !== asWord(want ? 1 : 0)) g.unexpected++;
    else g[want ? "accepted" : "tamperedRejected"]++;
  }
  const batchState = await batch(
    rpc,
    report.batches.map((b) => readAt("FhishSettlement", dep.settlement, "batches", [BigInt(b.id)])),
  );
  const finalIds = new Set();
  for (const [i, raw] of batchState.entries()) {
    const [from, to, , root, , finalAt, status] = viem.decodeFunctionResult({
      abi: abi("FhishSettlement"),
      functionName: "batches",
      data: raw,
    });
    const b = report.batches[i];
    assert.equal(b.from, Number(from));
    assert.equal(b.to, Number(to));
    assert.equal(b.root, root);
    b.finalAt = Number(finalAt);
    b.status = ["None", "Pending", "Challenged", "Invalid"][status];
    if (status === 1 && b.finalAt <= end) finalIds.add(b.id);
  }
  const seen = new Map();
  let covered = 0;
  for (const [i, o] of ops.entries()) {
    assert.equal(o.seq, i + 1);
    const b = leaves.get(o.seq);
    if (!b || o.result !== b.h || !finalIds.has(b.id)) {
      report.issues.push("missing/mismatched leaf " + o.seq);
      continue;
    }
    if (!seen.has(b.d)) {
      const f = path.join(ctDir, b.d.slice(2) + ".ct");
      if (!fs.existsSync(f)) {
        report.issues.push("missing ciphertext for " + o.seq);
        continue;
      }
      const raw = fs.readFileSync(f);
      assert.equal("0x" + createHash("sha3-256").update(raw).digest("hex"), b.d);
      assert.ok([0, 5].includes(raw[0]));
      const cipherType = raw[0] === 0 ? wasm.FheBool : wasm.FheUint64;
      const ciphertext = cipherType.safe_deserialize(raw.subarray(1), 1n << 30n);
      ciphertext.free();
      seen.set(b.d, raw[0]);
    }
    assert.equal(seen.get(b.d), o.ty);
    ++covered;
  }
  report.ciphertext = {
    operationCount: ops.length,
    typedDigestMatches: covered,
    distinctBlobs: seen.size,
    tfheDeserialized: seen.size,
  };
  if (dep.executor) {
    const [q, next] = await batch(rpc, [
      readAt("FhishExecutor", dep.executor, "seq"),
      readAt("FhishSettlement", dep.settlement, "nextSeq"),
    ]);
    assert.equal(Number(BigInt(q)), ops.length);
    assert.equal(Number(BigInt(next)), ops.length + 1);
  }
  report.storage = await storage({ rpc, map, dep, events: evs, txs, s, end });
  return report;
}
