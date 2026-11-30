// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import path from "node:path";
import { abi } from "../../packages/node/src/lib.mjs";
import { read, ROOT, viem } from "./common.mjs";

// A short number is attributable when the journal explicitly labels the opened value and its
// handle and transaction agree with an actual private-read event in the measured corpus.
export function journalDisclosures(dep, data) {
  const requests = new Map();
  for (const receipt of data.rcs) {
    for (const l of receipt.logs) {
      if (l.address.toLowerCase() !== dep.oracle.toLowerCase()) continue;
      const e = viem.decodeEventLog({ abi: abi("FhishDecryptionOracle"), ...l });
      if (e.eventName === "UserDecryptionRequested") {
        requests.set(receipt.transactionHash + "/" + e.args.handle, e.args.id);
      }
    }
  }
  const rows = [];
  for (
    const [root, visibility] of [[".data/diana/ops", "operator"], ["docs/proof", "published test evidence"]]
  ) {
    for (const f of fs.readdirSync(path.join(ROOT, root), { withFileTypes: true })) {
      if (
        !f.isFile() || !/\.(ndjson|json)$/.test(f.name) ||
        (visibility === "published test evidence" && !f.name.startsWith("diana"))
      ) continue;
      const file = path.join(root, f.name);
      const filePath = path.join(ROOT, file);
      const data = f.name.endsWith(".ndjson")
        ? fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line))
        : read(filePath);
      function visit(o, field) {
        if (!o || typeof o !== "object") return;
        const tx = o.tx ?? o.request;
        const id = requests.get(tx + "/" + o.handle);
        if (id !== undefined && o.value !== undefined && /^[0-9]+$/.test(String(o.value))) {
          rows.push({
            visibility,
            file,
            field,
            requestTx: tx,
            id: String(id),
            handle: o.handle,
            knownValue: String(o.value),
          });
        }
        for (const [k, v] of Object.entries(o)) visit(v, field ? field + "." + k : k);
      }
      visit(data, "");
    }
  }
  return rows;
}
