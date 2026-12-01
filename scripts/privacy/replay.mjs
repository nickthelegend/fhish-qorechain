import { historicalBob } from "./common.mjs";
// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { once } from "node:events";
import { abi, clients, NETWORKS, readSecret } from "../../packages/node/src/lib.mjs";
import { startCoprocessor } from "../../packages/node/src/coprocessor.mjs";
import { startNode } from "../../packages/node/src/kms-node.mjs";
import { inputEncryptor, fetchPublicKey, openDelivery, submitInput } from "../../packages/node/src/client.mjs";
import { contracts, json, markers, quantity, requireNode, ROOT, rpcCall, viem, wasm } from "./common.mjs";
import { thresholdEvidence } from "./threshold.mjs";
import { gatewayProbe } from "./probes.mjs";
import { scanTree } from "./scan.mjs";
const { decodeFunctionData, decodeEventLog, encodeFunctionData } = viem;
const urls = new Set();
const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
};
async function readOnlyRpc(upstream, block) {
  // Pin production service reads and exclude broadcasts from independent verification.
  const nativeFetch = globalThis.fetch;
  const head = await rpcCall(upstream, "eth_getBlockByNumber", quantity(block), false);
  const cache = new Map();
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const message = JSON.parse(Buffer.concat(chunks));
      for (const call of [].concat(message)) {
        if (
          ![
            "eth_call",
            "eth_getLogs",
            "eth_getTransactionReceipt",
            "eth_getBlockByNumber",
            "eth_chainId",
            "eth_blockNumber",
            "eth_getBalance",
            "eth_getCode",
          ].includes(call.method)
        ) throw Error("read-only audit RPC");
        call.params = (call.params ?? []).map((p) => p === "latest" ? quantity(block) : p);
        if (call.method === "eth_getLogs" && call.params[0].toBlock === "latest") {
          call.params[0].toBlock = quantity(block);
        }
      }
      if (message.method === "eth_blockNumber") { // return the real RPC response for the pinned block number
        res.end(json({ jsonrpc: "2.0", id: message.id, result: head.number }));
        return;
      }
      const key = JSON.stringify([message.method, message.params]);
      if (!Array.isArray(message) && cache.has(key)) {
        res.end(json({ jsonrpc: "2.0", id: message.id, result: cache.get(key) }));
        return;
      }
      const r = await nativeFetch(upstream, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: json(message),
      });
      res.writeHead(r.status);
      const text = await r.text();
      if (r.ok && !Array.isArray(message)) {
        const reply = JSON.parse(text);
        if (Object.hasOwn(reply, "result")) cache.set(key, reply.result);
      }
      res.end(text);
    } catch {
      res.writeHead(403);
      res.end("read-only audit RPC");
    }
  });
  return { server, url: await listen(server) };
}

export async function replay({ dep, end, data, dir, s, rpc }) {
  const live = path.join(ROOT, ".data/diana");
  const prodKeys = path.join(live, "keys");
  const hosted = process.env.FHISH_PRIVACY_HOSTED_GATEWAY?.replace(/\/$/, "");
  const services = [], previousRpc = NETWORKS.diana.rpc, originalFetch = globalThis.fetch;
  const guard = await readOnlyRpc(rpc, end);
  NETWORKS.diana.rpc = guard.url;
  const methods = {}, routes = {};
  const signer = hosted ? undefined : requireNode("viem/accounts").generatePrivateKey(); // ephemeral transaction identity; only read RPC is reachable
  const closeServer = (server) => new Promise((resolve) => server.close(resolve));
  const capture = async (url, init) => {
    const r = await originalFetch(url, init);
    if (urls.has(new URL(url).origin)) {
      const ref = new URL(url).pathname.split("/").slice(0, 2).join("/");
      routes[ref] = (routes[ref] ?? 0) + 1;
      s.scan("replay HTTP request", ref, [String(url), init?.headers ?? {}, init?.body ?? ""]);
      s.scan("replay HTTP response headers", ref, [r.status, Object.fromEntries(r.headers)]);
      s.scan("replay HTTP response", ref, Buffer.from(await r.clone().arrayBuffer()));
    }
    return r;
  };
  globalThis.fetch = capture;
  const oldLog = console.log;
  console.log = (...args) => s.scan("replay service log", "diana service", args.map(String).join(" "));
  try {
    const start = async (startService) => {
      const reserved = http.createServer();
      const url = await listen(reserved);
      await closeServer(reserved);
      const service = await startService(Number(new URL(url).port));
      services.push(service);
      urls.add(url);
      return url;
    };
    const cd = path.join(dir, "cop");
    const localGateway = async () => {
      const keys = path.join(cd, "keys"), ct = path.join(cd, "coprocessor/ct");
      fs.mkdirSync(keys, { recursive: true, mode: 0o700 });
      fs.mkdirSync(ct, { recursive: true });
      for (const n of ["tfhe", "coprocessor.mldsa.seed"]) {
        fs.symlinkSync(path.join(prodKeys, n), path.join(keys, n));
      }
      const snapshot = JSON.parse(fs.readFileSync(path.join(live, "coprocessor/state.json")));
      snapshot.ops = snapshot.ops.filter((op) => op.block <= end);
      snapshot.batches = snapshot.batches.filter((b) => b && b.block <= end);
      snapshot.handles = Object.fromEntries(snapshot.ops.map((o) => [o.result, o.digest.slice(2)]));
      snapshot.fromBlock = end + 1;
      const { pub: snapshotClient } = clients("diana");
      assert.equal(
        BigInt(snapshot.ops.length),
        await snapshotClient.readContract({
          address: dep.executor,
          abi: abi("FhishExecutor"),
          functionName: "seq",
        }),
      );
      assert.equal(
        BigInt(snapshot.batches.length),
        await snapshotClient.readContract({
          address: dep.settlement,
          abi: abi("FhishSettlement"),
          functionName: "batchCount",
        }),
      );
      fs.writeFileSync(path.join(cd, "coprocessor/state.json"), JSON.stringify(snapshot));
      for (const f of fs.readdirSync(path.join(live, "coprocessor/ct"))) {
        if (f.endsWith(".ct")) fs.symlinkSync(path.join(live, "coprocessor/ct", f), path.join(ct, f));
      }
      return start((port) =>
        startCoprocessor({
          network: "diana",
          port,
          dataDir: cd,
          deployment: dep,
          privateKey: signer,
          batchEveryMs: 2 ** 30,
        })
      );
    };
    const gateway = hosted || await localGateway();
    urls.add(new URL(gateway).origin);
    const spec = contracts(dep), pk = await fetchPublicKey(gateway);
    assert.ok(Buffer.from(pk).equals(fs.readFileSync(path.join(prodKeys, "tfhe/public_key.bin"))));
    const encrypt = await inputEncryptor(wasm, gateway, dep);
    const gatewayTiming = await gatewayProbe(gateway, encrypt, dep);
    const seen = new Set();
    const byContract = {
      FhishToken: "payment",
      PrivatePayroll: "salary",
      ConfidentialOTC: "quote",
      PrivateLending: "debt",
      SalaryBandScore: "feature",
      PrivateAirdrop: "allocation",
      MultiLimitMandate: "limit",
      SealedAuction: "bid",
      SecretTally: "ballot",
      SpendMandate: "limit",
      EncryptedScore: "feature",
      ConfidentialQOR: "payment",
    };
    for (const [i, t] of data.txs.entries()) {
      const contract = spec[t.to?.toLowerCase()], r = data.rcs[i];
      if (!byContract[contract] || BigInt(r.status) !== 1n) continue;
      const { functionName, args } = decodeFunctionData({ abi: abi(contract), data: t.input });
      const ballot = t.from.toLowerCase() === dep.roles.bob.toLowerCase() ? false : true;
      const key = t.to + "/" + functionName + (functionName === "vote" ? "/" + ballot : "");
      if (seen.has(key)) continue;
      const ops = r.logs.filter((l) => l.address.toLowerCase() === dep.executor.toLowerCase()).map((l) =>
        decodeEventLog({ abi: abi("FhishExecutor"), ...l })
      ).filter((l) => l.eventName === "FheOp" && l.args.op === 7);
      if (!ops.length) continue;
      seen.add(key);
      const marker = functionName === "unwrap" ? "withdraw" : byContract[contract],
        replacements = new Map(),
        evidence = [];
      for (const { args: a } of ops) {
        const ty = parseInt(a.c.slice(-4, -2), 16), value = ty === 0 ? ballot : markers[marker];
        const user = "0x" + a.b.slice(-40);
        const list = await encrypt(ty, value, user, a.caller);
        const input = await submitInput(gateway, { ty, list, user, app: a.caller });
        replacements.set(a.c, input.handle);
        replacements.set(a.a, input.proof);
        evidence.push({ handle: input.handle, ctDigest: input.ctDigest });
      }
      const rewrite = (x) => {
        if (Array.isArray(x)) return x.map(rewrite);
        if (x && typeof x === "object") {
          return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, rewrite(v)]));
        }
        if (typeof x === "string" && x.length > 14000) return replacements.get(x.slice(0, 66)) ?? x;
        return replacements.get(x) ?? x;
      };
      const calldata = encodeFunctionData({ abi: abi(contract), functionName, args: rewrite(args) });
      assert.notEqual(calldata, t.input);
      const at = quantity(BigInt(t.blockNumber) - 1n);
      s.scan("fresh Diana calldata JSON", key, calldata);
      s.scan("fresh Diana calldata bytes", key, Buffer.from(calldata.slice(2), "hex"));
      const out = await rpcCall(
        rpc,
        "eth_call",
        { from: t.from, to: t.to, data: calldata, value: t.value },
        at,
      );
      methods[key] = {
        contract,
        method: functionName,
        knownInput: marker === "ballot" ? ballot : marker,
        archiveBlock: Number(BigInt(at)),
        originalTx: t.hash,
        returned: out,
        inputs: evidence,
      };
    }
    const nodeUrls = hosted ? [0, 1, 2].map(i => hosted + "/node" + i) : [];
    for (let index = 0; !hosted && index < 3; index++) {
      const nodeDir = path.join(dir, "service" + index),
        nodeKeys = path.join(nodeDir, "keys", "node" + index);
      fs.mkdirSync(nodeKeys, { recursive: true, mode: 0o700 });
      fs.symlinkSync(path.join(prodKeys, "tfhe"), path.join(nodeDir, "keys/tfhe"));
      for (const name of ["shares.sealed", "mldsa.seed", "kem.seed"]) {
        fs.symlinkSync(path.join(prodKeys, "node" + index, name), path.join(nodeKeys, name));
      }
      nodeUrls.push(
        await start((port) =>
          startNode({
            network: "diana",
            port,
            index,
            dataDir: nodeDir,
            deployment: dep,
            privateKey: signer,
            peers: [],
            coprocessorUrl: gateway,
            pollMs: 2 ** 30,
          })
        ),
      );
    }
    const { pub } = clients("diana");
    const source = historicalBob(JSON.parse(fs.readFileSync(path.join(ROOT, "docs/proof/diana-e2e.json"))).steps.find((x) =>
      x.step === "Pay"
    ).bob);
    const receipt = await pub.getTransactionReceipt({ hash: source.tx });
    const totals = JSON.parse(fs.readFileSync(path.join(prodKeys, "public.json")));
    const options = {
      network: "diana",
      pub,
      wallet: { account: { address: dep.roles.bob } },
      dep,
      handle: source.handle,
      receipt,
      nodeUrls,
      committeeKeyHashes: totals.nodes.map((n) =>
        n.mldsaKeyHash
      ),
    };
    const seal = requireNode("@qorechain/qoreseal");
    const sealKeys = seal.sealKeysFromSeed(
      viem.hexToBytes("0x" + readSecret(path.join(prodKeys, "accounts/user_bob.kem.seed"))),
    );
    const got = await openDelivery({ ...options, sealKeys });
    assert.equal(String(got.value), source.value);
    await assert.rejects(openDelivery({ ...options, sealKeys: seal.generateSealKeys() }), /only 0 node/);
    const evidence = await thresholdEvidence({
      network: "diana",
      pub,
      dep,
      nodeUrls,
      id: got.requestId,
      handle: source.handle,
      user: dep.roles.bob,
      sealKeys,
      expected: BigInt(source.value),
      committeeKeyHashes: options.committeeKeyHashes,
    });
    let denied = false;
    try {
      await pub.simulateContract({
        address: dep.oracle,
        abi: abi("FhishDecryptionOracle"),
        functionName: "requestUserDecryption",
        args: [source.handle],
        account: dep.roles.agent,
      });
    } catch (e) {
      denied = e.cause?.data?.errorName === "NotAllowed" || /NotAllowed/.test(e.message);
    }
    assert.ok(denied);
    if (!hosted) {
      scanTree(s, cd, "fresh relayer disk", (f) => f === "keys");
      for (let i = 0; i < 3; i++) {
        scanTree(s, path.join(dir, "service" + i), "fresh KMS disk", (f) => f === "keys");
      }
    }
    return {
      mode:
        "eth_call at the parent of the mined transaction, fresh TFHE ciphertexts and production gateway attestations",
      custodyEndpoint: hosted || "loopback replay",
      serviceDiskAndLogCapture: !hosted,
      methods,
      routes,
      gatewayTiming,
      sealedRead: {
        request: String(got.requestId),
        requestTx: source.tx,
        handle: source.handle,
        authorizedMatchesKnownValue: true,
        nodes: got.nodes,
        envelopeHashes: got.envelopes.map((e) => e.envelopeHash),
        wrongRecipientRefused: true,
        unauthorizedRequestRefused: denied,
        ...evidence,
      },
    };
  } finally {
    for (const service of services.reverse()) await service.close();
    await closeServer(guard.server);
    urls.clear();
    NETWORKS.diana.rpc = previousRpc;
    globalThis.fetch = originalFetch;
    console.log = oldLog;
  }
}
