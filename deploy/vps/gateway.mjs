import http from "node:http";
import { network, payment, admitsInput, pinnedInputScheme } from "./diana.mjs";
import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const deployment = JSON.parse(fs.readFileSync(new URL("./diana.json", import.meta.url)));
const pay = JSON.parse(fs.readFileSync(new URL("./diana-e2e.json", import.meta.url))).steps.find(s => s.step === "Pay");
const cors = { "access-control-allow-origin": "https://fhish-qorechain.vercel.app", "vary": "Origin" };
const unavailable = "Setup required · The Diana relayer service is offline.";

function json(res, status, body) {
  res.writeHead(status, { ...cors, "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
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
  if (method === "GET" && path === "/watchtower/status") return "http://watchtower:8713/status";
  const node = /^\/node([012])\/(status|user-decrypt)$/.exec(path);
  if (node && method === (node[2] === "status" ? "GET" : "POST")) return `http://node${node[1]}:${8710 + Number(node[1])}/${node[2]}`;
  if ((method === "POST" && path === "/input") ||
      (method === "GET" && /^\/(proof-checks(?:\/[1-9]\d{0,9})?|proof-blobs\/0x[0-9a-f]{64})$/.test(path))) {
    return "http://proof-checks:8720" + path;
  }
  if ((method === "GET" && /^\/(ops|keys\/(?:public|crs)|ct\/(?:0x)?[0-9a-f]{64}|batch\/\d+|handle\/0x[0-9a-f]{64})$/.test(path))) {
    return "http://coprocessor:8701" + path;
  }
}

// Only these public binaries and exact content-addressed ciphertexts can be streamed.
const archive = new Map([
  ["/replay/server_key.bin", ["/replay/server_key.bin", 192 * 1024 ** 2]],
  ["/replay/evaluator", ["/replay/evaluator", 32 * 1024 ** 2]],
  ["/replay/input-verifier", ["/replay/input-verifier", 32 * 1024 ** 2]],
]);
let downloads = 0;
async function serveArchive(req,res,path) {
  const ct = /^\/replay\/ct\/(?:0x)?([0-9a-f]{64})$/.exec(path);
  const item = ct ? ["/replay/ct/" + ct[1] + ".ct", 1024 ** 2] : archive.get(path);
  if (!item) return json(res,404,{error:"Unknown replay object"});
  if (!["HEAD","GET"].includes(req.method)) return json(res,405,{error:"Read-only archive"});
  if (downloads >= 4) return json(res,429,{error:"Replay downloads busy"});
  downloads++;
  try {
    const stat = await fs.promises.lstat(item[0]).catch(() => null);
    if (!stat?.isFile()) return json(res,404,{error:"Replay object unavailable"});
    if (stat.size > item[1]) return json(res,413,{error:"Replay object exceeds size limit"});
    res.writeHead(200,{...cors,"content-type":"application/octet-stream","content-length":stat.size,
      "x-content-type-options":"nosniff","cache-control":ct ? "public, max-age=31536000, immutable" : "no-cache"});
    if (req.method === "HEAD") return res.end();
    await pipeline(fs.createReadStream(item[0]),res,{signal:AbortSignal.timeout(300000)});
  } finally { downloads--; }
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
      if (target === "http://proof-checks:8720/input") {
        let input;
        try { input = JSON.parse(options.body); }
        catch { return json(res, 400, {error:"Invalid input JSON"}); }
        if (!admitsInput(input)) return json(res, 400, {error:"Expected input proof scheme " + pinnedInputScheme});
      }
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
      return json(res, 200, await live(path, path === "/health" ? () => network(deployment.chainId) : () => payment(deployment, pay)));
    }
    if (req.method === "GET" && path === "/status") {
      const refill = live("demo-refill", async () => {
        const r = await fetch("http://fhish-demo-sessions:8080/health", { signal: AbortSignal.timeout(2000) });
        if (!r.ok) throw Error("Demo health unavailable");
        const health = await r.json();
        return { ...health.refill, state: health.refill?.state ?? "setup_required", readyAccounts: health.ready };
      }).catch(() => ({ state: "unavailable" }));
      let status = 503, body = { error: unavailable };
      if (process.env.FHISH_RELAYER_ENABLED === "1") {
        try {
          const r = await fetch("http://coprocessor:8701/status", { signal: AbortSignal.timeout(6000) });
          body = await r.json();
          status = r.status;
          if (typeof body.stats?.errors === "number") {
            body.statsInfo = {
              scope: "Since the current coprocessor process started",
              errors: "Failed polling ticks. Each failed attempt to index events, evaluate operations, checkpoint or settle a batch counts once. Retries of the same batch count again.",
            };
          }
        } catch { /* The demo pool can still report its health. */ }
      }
      return json(res, status, { ...body, refill: await refill });
    }
    if (path.startsWith("/replay/")) return await serveArchive(req,res,path);
    const target = serviceRoute(req.method, path);
    if (target) {
      if (process.env.FHISH_RELAYER_ENABLED !== "1") return json(res, 503, { error: unavailable });
      return await forward(req, res, target);
    }
    json(res, 404, { error: "Route not found" });
  } catch {
    if (res.headersSent) res.destroy();
    else json(res, 503, { error: "Unable to verify this read against Diana" });
  }
});
server.requestTimeout = 35000;
server.listen(8080, "0.0.0.0");
