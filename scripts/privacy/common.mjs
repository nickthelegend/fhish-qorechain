// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { ROOT } from "../../packages/node/src/lib.mjs";

import { publicReport } from "./publication.mjs";
export { ROOT };
// This reference belongs to the operator journal. Check its binding before using the opening.
export function historicalBob(publicRow) {
  const row = read(path.join(ROOT, ".data/diana/ops/actions.json")).afterSend_B;
  if (row.tx !== publicRow.tx || row.handle !== publicRow.handle || row.digest !== publicRow.digest || !/^\d+$/.test(row.value))
    throw Error("The local recipient journal does not match the historical request");
  return row;
}
export const requireNode = createRequire(path.join(ROOT, "packages/node/package.json"));
export const viem = requireNode("viem");
export const wasm = requireNode("node-tfhe");
export const json = (x) => JSON.stringify(x, (_, v) => typeof v === "bigint" ? String(v) : v);
export const hash = (b) => createHash("sha256").update(b).digest("hex");
export const read = (f) => JSON.parse(fs.readFileSync(f));
// Install a complete report in one rename. The independent live observations keep their
// original timestamps when the historical Diana corpus is measured again.
export function writeReport(file, report) {
  if (report.network === "qorechain-diana" && fs.existsSync(file)) {
    const previous = read(file);
    if (
      previous.network === report.network && previous.executor === report.executor &&
      previous.activeCommittee?.executor === report.executor &&
      previous.minedSelfTransfer?.executor === report.executor
    ) {
      for (const key of ["activeCommittee", "minedSelfTransfer", "activeEvidenceVerifiedAt"]) {
        report[key] ??= previous[key];
      }
    }
  }
  const tmp = file + "." + process.pid + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(publicReport(path.basename(file), JSON.parse(json(report))), null, 2) + "\n", { flag: "wx" });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
export const quantity = (n) => "0x" + BigInt(n).toString(16);
export const flip = (h) => h.slice(0, -2) + (parseInt(h.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");

// Public audit vectors. None are production customer inputs. No generated key is exported.
export const markers = Object.fromEntries(
  Object.entries({
    payment: "1be524a3f198b76d",
    bid: "76d9b2e043ac851f",
    salary: "234b7ed592a16c83",
    quote: "16a4be39c527d08f",
    debt: "537bfc091ae4826d",
    feature: "0f27ab49651d3ce8",
    allocation: "6c04d3a12f958be7",
    limit: "4b01d79c263ae58f",
    overLimit: "4b01d79c263ae590",
    withdraw: "29bc061ef7d3845a",
  }).map(([k, v]) => [k, BigInt("0x" + v)]),
);
export const core = {
  executor: "FhishExecutor",
  committee: "FhishCommittee",
  oracle: "FhishDecryptionOracle",
  settlement: "FhishSettlement",
  sealKeys: "SealKeyRegistry",
  token: "ConfidentialQOR",
  score: "EncryptedScore",
  mandate: "SpendMandate",
};
const tokens = new Set(["Cash", "Goods", "Native", "BridgeWrapper", "BridgeConverter"]);
export function contracts(dep) {
  return Object.fromEntries(
    [
      ...Object.entries(core).map(([k, n]) => [dep[k], n]),
      ...Object.entries(dep.useCases ?? {}).map(([k, a]) => [a, tokens.has(k) ? "FhishToken" : k]),
    ]
      .filter(([a]) => a).map(([a, n]) => [a.toLowerCase(), n]),
  );
}

export async function batch(rpc, calls, width = 35) {
  const result = [];
  for (let i = 0; i < calls.length; i += width) {
    const body = calls.slice(i, i + width).map(([method, params], id) => ({
      jsonrpc: "2.0",
      id: id + 1,
      method,
      params,
    }));
    let err;
    for (let attempt = 0; attempt < 4; ++attempt) {
      try {
        const res = await fetch(rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: json(body),
          signal: AbortSignal.timeout(45000),
        });
        if (!res.ok) throw Error("HTTP " + res.status);
        const replies = await res.json();
        if (!Array.isArray(replies) || replies.length !== body.length) throw Error("incomplete batch");
        const byId = new Map(replies.map((x) => [x.id, x]));
        const values = body.map(({ id, method }) => {
          const r = byId.get(id);
          if (!r || r.error || !Object.hasOwn(r, "result")) {
            throw Error(method + ": " + (r?.error?.message ?? "missing response"));
          }
          return r.result;
        });
        result.push(...values);
        err = null;
        break;
      } catch (e) {
        err = e;
        if (attempt < 3) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    if (err) throw err;
  }
  return result;
}
export const rpcCall = async (rpc, method, ...params) => (await batch(rpc, [[method, params]]))[0];
