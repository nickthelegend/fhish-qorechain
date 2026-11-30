// MIT · Copyright (c) 2026 Nivesh Gajengi
// One evaluation store per suite. All handle->digest bindings live in Foundry state so snapshot rollback is exact.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mldsa87 } from "@qorechain/pqc";
import { decodeAbiParameters, encodeAbiParameters, parseAbiParameters, toHex } from "viem";
import { startEngines } from "./engine-fixture.mjs";
import { engineRequestFor, OPS, ROOT, signDigest } from "../../src/lib.mjs";

const encode = (types, values) => encodeAbiParameters(parseAbiParameters(types), values);
const decode = (types, data) => decodeAbiParameters(parseAbiParameters(types), data);
const keys = Array.from({ length: 4 }, () => mldsa87.keygen());
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-ffi-"));
const socket = path.join(directory, "ffi.sock");
let f;
const server = http.createServer(async (req, res) => {
  try {
    let data = "";
    for await (const chunk of req) data += chunk;
    let output;
    switch (req.url) {
      case "/keys":
        output = encode("bytes[4]", [keys.map(k => toHex(k.publicKey))]);
        break;
      case "/sign": {
        const [i, digest] = decode("uint8, bytes32", data);
        output = encode("bytes", [signDigest(keys[i].secretKey, digest)]);
        break;
      }
      case "/input": {
        const [v] = decode("uint64", data);
        output = "0x" + await f.encrypted(v);
        break;
      }
      case "/open": {
        const [digest] = decode("bytes32", data);
        output = encode("uint64", [await f.open(digest)]);
        break;
      }
      case "/evaluate": {
        const [records] = decode("(uint8 op,bytes32 result,bytes32[3] args,bytes32[3] prior)[]", data);
        const digests = new Map();
        for (const r of records) {
          const [a, b, c] = r.args;
          const name = OPS[r.op];
          const d = name === "input" ? a : "0x" + (await f.evaluator.request(
            engineRequestFor({ op: name, a, b, c }, h => digests.get(h) ?? r.prior[r.args.indexOf(h)]),
          )).digest;
          digests.set(r.result, d);
        }
        output = encode("bytes32[]", [[...digests.values()]]);
        break;
      }
      default: throw new Error("unknown FFI operation");
    }
    res.end(output);
  } catch (err) { console.error(err.message); res.writeHead(500).end(); }
});
try {
  f = await startEngines();
  server.listen(socket);
  await once(server, "listening");
  const proc = spawn("forge", ["test", "--offline", "--match-path", "test/production/*.t.sol", "-vv"], {
    cwd: path.join(ROOT, "packages/contracts"), stdio: "inherit",
    env: { FOUNDRY_FUZZ_RUNS: "32", FOUNDRY_INVARIANT_RUNS: "16", FOUNDRY_INVARIANT_DEPTH: "8", ...process.env,
      FOUNDRY_INVARIANT_FAIL_ON_REVERT: "true", FHISH_FFI_SOCKET: socket },
  });
  const [code] = await once(proc, "exit");
  process.exitCode = code ?? 1;
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await f?.close();
  fs.rmSync(directory, { recursive: true, force: true });
}
