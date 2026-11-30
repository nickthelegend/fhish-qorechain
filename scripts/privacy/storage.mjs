// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { abi } from "../../packages/node/src/lib.mjs";
import { batch, quantity, ROOT, viem } from "./common.mjs";
const { keccak256, encodeAbiParameters, toHex } = viem;
function layouts() {
  const root = path.join(ROOT, "packages/contracts"), sources = {};
  for (const f of fs.readdirSync(path.join(root, "src"), { recursive: true })) {
    if (f.endsWith(".sol")) {
      sources["src/" + f] = { content: fs.readFileSync(path.join(root, "src", f), "utf8") };
    }
  }
  const compiler = process.env.SOLC ??
    path.join(os.homedir(), "Library/Application Support/svm/0.8.28/solc-0.8.28");
  const version = execFileSync(compiler, ["--version"], { encoding: "utf8" });
  assert.match(version, /Version: 0\.8\.28/);
  const out = JSON.parse(
    execFileSync(compiler, ["--standard-json"], {
      input: JSON.stringify({
        language: "Solidity",
        sources,
        settings: { outputSelection: { "*": { "*": ["storageLayout"] } } },
      }),
      maxBuffer: 10 << 20,
    }),
  );
  if (!out.contracts) throw Error("solc did not return storage layouts");
  return Object.assign({}, ...Object.values(out.contracts));
}
export async function storage({ rpc, map, dep, events, txs, s, end }) {
  const all = layouts(), report = {}, slots = new Map(), arrays = [];
  const addresses = new Set(
    [...Object.values(dep.roles ?? {}), ...Object.keys(map), ...txs.map((x) => x.from)].map((a) =>
      a.toLowerCase()
    ),
  );
  const acl = [], seq = [], results = [], pub = [], runs = [], moves = [], nested = {}, ids = new Set([0n]);
  for (const { eventName: n, args: a, address } of events) {
    for (const [k, v] of Object.entries(a)) {
      if (typeof v === "string" && /^0x[0-9a-f]{40}$/i.test(v)) addresses.add(v.toLowerCase());
      if (typeof v === "bigint" && /^(id|requestId|nonce)$/i.test(k)) ids.add(v);
    }
    if (n === "FheOp") {
      seq.push([a.seq]);
      results.push([a.result]);
      acl.push([a.result, a.caller]);
    }
    if (n === "Allowed") acl.push([a.handle, a.account]);
    if (n === "MadePubliclyDecryptable") pub.push([a.handle]);
    if (n === "Payslip") runs.push([a.employer, a.run]);
    if (n === "ConfidentialTransfer" && a.amount) moves.push([a.amount]);
    const fields = {
      OperatorSet: ["operatorUntil", "holder", "operator"],
      Approval: ["confidentialAllowance", "holder", "spender"],
      ViewGrant: ["viewers", "holder", "viewer"],
    }[n];
    if (n === "Approval" && a.value !== undefined && a.holder && a.spender) {
      (nested[address + "/allowance"] ??= []).push([a.holder, a.spender]);
    }
    if (fields && a[fields[1]] && a[fields[2]]) {
      (nested[address + "/" + fields[0]] ??= []).push([a[fields[1]], a[fields[2]]]);
    }
  }
  function add(address, slot, label) {
    const key = address + "/" + slot;
    if (!slots.has(key)) slots.set(key, { address, slot, label });
  }
  const keys = {
    accAt: seq,
    producedBy: results,
    _acl: acl,
    publicDecryptable: pub,
    processed: runs,
    movement: moves,
  };
  for (const [address, name] of Object.entries(map)) {
    const { storage, types } = all[name].storageLayout;
    report[address] = { contract: name, fields: storage.map((x) => x.label), words: 0, nonzero: 0 };
    // The FHE library writes its namespaced executor configuration using assembly.
    if (abi(name).some((e) => e.type === "function" && e.name === "fhishExecutor")) {
      const slot = 0xba579a85b77333168b91bb6bc4793f1aa5c8b21227cfee096c69bb8605df6500n;
      add(address, slot, "FHE.CONFIG_SLOT");
      report[address].fields.push("FHE.CONFIG_SLOT");
    }
    function walk(type, slot, label) {
      const t = types[type];
      add(address, slot, label);
      if (t.encoding === "dynamic_array" || t.encoding === "bytes") {
        arrays.push({ address, slot, label, t, types, walk });
        return;
      }
      if (t.encoding === "mapping") {
        let tuples = keys[label] ?? nested[address + "/" + label];
        if (!tuples) {
          const key = types[t.key].label;
          if (types[t.value].encoding === "mapping") tuples = []; // No matching write event in this scenario.
          else if (key === "address") tuples = [...addresses].map((a) => [a]);
          else if (key.startsWith("uint")) {
            tuples = [
              ...ids,
              ...Array.from({ length: addresses.size + 1 }, (_, i) => BigInt(i)),
            ].map((i) => [i]);
          } else throw Error("unhandled mapping " + label);
        }
        for (const tuple of tuples) {
          let at = slot, m = t;
          for (const k of tuple) {
            at = BigInt(
              keccak256(encodeAbiParameters([{ type: types[m.key].label }, { type: "uint256" }], [k, at])),
            );
            if (types[m.value].encoding === "mapping") m = types[m.value];
          }
          walk(m.value, at, label + "[]");
        }
      } else if (t.members) {
        for (const member of t.members) {
          walk(member.type, slot + BigInt(member.slot), label + "." + member.label);
        }
      } else {for (let i = 1; i < Math.ceil(Number(t.numberOfBytes) / 32); i++) {
          add(address, slot + BigInt(i), label);
        }}
    }
    for (const f of storage) walk(f.type, BigInt(f.slot), f.label);
  }
  const get = (items) =>
    batch(
      rpc,
      items.map(({ address, slot }) => ["eth_getStorageAt", [address, quantity(slot), quantity(end)]]),
    );
  const lengths = await get(arrays);
  for (const [i, { address, slot, label, t, types, walk }] of arrays.entries()) {
    const v = BigInt(lengths[i]), at = BigInt(keccak256(toHex(slot, { size: 32 })));
    if (t.encoding === "bytes") {
      if (v % 2n === 1n) {
        for (let j = 0n; j < (v / 2n + 31n) / 32n; j++) add(address, at + j, label + ".bytes");
      }
    } else {
      assert.ok(v <= 100000n, "unexpected array length");
      const elem = types[t.base], width = Number(elem.numberOfBytes);
      if (width < 32) {
        for (let j = 0; j < Math.ceil(Number(v) / Math.floor(32 / width)); j++) {
          add(address, at + BigInt(j), label + "[]");
        }
      } else for (let j = 0n; j < v; j++) walk(t.base, at + j * BigInt(Math.ceil(width / 32)), label + "[]");
    }
  }
  const items = [...slots.values()], words = await get(items);
  const checksum = await import("node:crypto").then((m) => m.createHash("sha256"));
  for (const [i, { address, slot, label }] of items.entries()) {
    const word = words[i];
    assert.match(word, /^0x[a-f0-9]{64}$/i);
    const ref = address + "/" + quantity(slot) + "/" + label;
    s.scan("storage JSON", ref, word);
    s.scan("storage bytes", ref, Buffer.from(word.slice(2), "hex"));
    checksum.update(ref + "=" + word + "\n");
    report[address].words++;
    if (BigInt(word) !== 0n) report[address].nonzero++;
  }
  return {
    compiler: "0.8.28",
    block: end,
    words: items.length,
    sha256: checksum.digest("hex"),
    contracts: report,
    scope:
      "Declared roots, packed fields, structs, dynamic contents, observed writes to nested mappings and scenario actors/IDs. Unobserved mapping preimages are not enumerable.",
  };
}
