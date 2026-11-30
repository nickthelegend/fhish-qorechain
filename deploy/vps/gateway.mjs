import http from "node:http";
import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const deployment = JSON.parse(fs.readFileSync(new URL("./diana.json", import.meta.url)));
const pay = JSON.parse(fs.readFileSync(new URL("./diana-e2e.json", import.meta.url))).steps.find(s => s.step === "Pay");
const rpc = "https://evm-testnet.qore.host";
const cors = { "access-control-allow-origin": "https://fhish-qorechain.vercel.app", "vary": "Origin" };
const unavailable = "Setup required · The Diana relayer service is offline.";

function json(res, status, body) {
  res.writeHead(status, { ...cors, "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function read(method, params = []) {
  const response = await fetch(rpc, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new Error("Diana RPC unavailable");
  const { result } = await response.json();
  if (result == null) throw new Error("Diana did not return a result");
  return result;
}

async function network() {
  const [id, block] = await Promise.all([read("eth_chainId"), read("eth_blockNumber")]);
  if (Number(id) !== deployment.chainId || !/^0x[0-9a-f]+$/i.test(block)) throw new Error("Unexpected Diana RPC response");
  return { network: "qorechain-diana", chainId: Number(id), block: Number(block) };
}

async function event(hash, target, emitter, topic) {
  const receipt = await read("eth_getTransactionReceipt", [hash]);
  const log = receipt.logs?.find(l => l.address.toLowerCase() === emitter && l.topics[0] === topic);
  if (receipt.status !== "0x1" || receipt.transactionHash !== hash || receipt.to?.toLowerCase() !== target || !log) {
    throw new Error("Receipt does not match the recorded payment");
  }
  return { transaction: hash, block: Number(receipt.blockNumber), log, logs: receipt.logs };
}

async function payment() {
  const { token, oracle, roles } = deployment;
  const [chain, sent, opened, withdrawal, transaction] = await Promise.all([
    network(),
    event(pay.transfer, token, token, "0xa061fba70430e74d1d2a04dff914cab7a7505b510e0f6c9272a1f677de5f1c2e"),
    event(pay.bob.tx, oracle, oracle, "0x13be95411be58e326842702bb18db3c0c8f362e2d27161b92cade37a7852ee16"),
    event(pay.withdrawal.settled, oracle, oracle, "0x3088ca041a0ed8d6e410e48a44c8ec2f58423bd27df480db15ace2c27ee5343a"),
    read("eth_getTransactionByHash", [pay.transfer]),
  ]);
  const address = (topic) => "0x" + topic.slice(-40);
  const bob = roles.bob.toLowerCase();
  const input = sent.logs.find(l => l.address.toLowerCase() === deployment.executor &&
    l.topics[0] === "0x160df21efd3b8e4f7cfd5391059bab27fd85ed5c29243856a5d4c3538c694c4e" &&
    address(l.topics[3]) === token && BigInt("0x" + l.data.slice(2, 66)) === 7n);
  if (!input) throw new Error("Missing encrypted input in the transfer receipt");
  const words = withdrawal.log.data.slice(2).match(/.{64}/g);
  if (address(sent.log.topics[1]) !== roles.alice.toLowerCase() || address(sent.log.topics[2]) !== bob ||
      address(opened.log.topics[3]) !== bob || opened.log.topics[2] !== pay.bob.handle ||
      words?.length !== 5 || "0x" + words[4] !== pay.withdrawal.receiptHash ||
      BigInt("0x" + words[0]).toString() !== pay.withdrawal.units || BigInt("0x" + words[3]).toString() !== pay.withdrawal.signerBitmap) {
    throw new Error("Payment events disagree with the deployment record");
  }
  if (transaction.hash !== pay.transfer || transaction.to?.toLowerCase() !== token ||
      transaction.from?.toLowerCase() !== roles.alice.toLowerCase() || Number(transaction.blockNumber) !== sent.block) {
    throw new Error("Unexpected transfer calldata");
  }
  const before = sent.block - 1;
  const simulation = await read("eth_call", [{ from: transaction.from, to: token, data: transaction.input }, "0x" + before.toString(16)])
    .then(result => result === "0x" ? "accepted" : "unavailable", () => "unavailable");
  return { ...chain, transferReplay: { state: simulation, atBlock: before }, encryptedInput: { sequence: Number(input.topics[1]), handle: input.topics[2], digest: "0x" + input.data.slice(66, 130) },
    transfer: { transaction: sent.transaction, block: sent.block, recipient: bob },
    privateReadRequest: { transaction: opened.transaction, block: opened.block, handle: opened.log.topics[2] },
    publicSettlement: { transaction: withdrawal.transaction, block: withdrawal.block, amountBaseUnits: pay.withdrawal.units,
      signerBitmap: pay.withdrawal.signerBitmap, receiptHash: pay.withdrawal.receiptHash } };
}

// Share in-flight reads and briefly retain successful answers when several judges open the same page.
const cached = new Map();
function live(path, fn) {
  const entry = cached.get(path);
  if (entry && Date.now() < entry.expires) return entry.promise;
  const promise = fn().catch(error => { cached.delete(path); throw error; });
  cached.set(path, { promise, expires: Date.now() + 8000 });
  return promise;
}

function serviceRoute(method, path) {
  const node = /^\/node([012])\/(status|user-decrypt)$/.exec(path);
  if (node && method === (node[2] === "status" ? "GET" : "POST")) return `http://node${node[1]}:${8710 + Number(node[1])}/${node[2]}`;
  if ((method === "POST" && path === "/input") ||
      (method === "GET" && /^\/(status|ops|keys\/public|ct\/(?:0x)?[0-9a-f]{64}|batch\/\d+|handle\/0x[0-9a-f]{64})$/.test(path))) {
    return "http://coprocessor:8701" + path;
  }
}

let activePosts = 0;
async function forward(req, res, target) {
  const post = req.method === "POST";
  if (post && activePosts >= 3) return json(res, 429, { error: "Relayer busy. Try again shortly." });
  if (post) activePosts++;
  try {
    const options = { method: req.method, redirect: "error", signal: AbortSignal.timeout(post ? 30000 : 6000) };
    if (post) {
      if (req.headers["content-type"]?.split(";")[0] !== "application/json") return json(res, 415, { error: "Expected JSON" });
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) return json(res, 413, { error: "Request too large" });
        chunks.push(chunk);
      }
      options.headers = { "content-type": "application/json" };
      options.body = Buffer.concat(chunks);
    }
    const upstream = await fetch(target, options);
    res.writeHead(upstream.status, { ...cors, "content-type": upstream.headers.get("content-type") || "application/octet-stream", "cache-control": "no-store" });
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (!res.headersSent) json(res, 503, { error: unavailable });
    else res.destroy();
  } finally {
    if (post) activePosts--;
  }
}

const server = http.createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...cors, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "Content-Type" });
      return res.end();
    }
    if (req.method === "GET" && (path === "/health" || path === "/payment")) {
      return json(res, 200, await live(path, path === "/health" ? network : payment));
    }
    const target = serviceRoute(req.method, path);
    if (target) {
      if (process.env.FHISH_RELAYER_ENABLED !== "1") return json(res, 503, { error: unavailable });
      return await forward(req, res, target);
    }
    json(res, 404, { error: "Route not found" });
  } catch {
    json(res, 503, { error: "Unable to verify this read against Diana" });
  }
});
server.requestTimeout = 35000;
server.listen(8080, "0.0.0.0");
