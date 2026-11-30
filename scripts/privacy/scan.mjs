// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import path from "node:path";
import { json, markers } from "./common.mjs";

export function patterns(name, value) {
  const hex = value.toString(16);
  const packed = hex.padStart(Math.ceil(hex.length / 2) * 2, "0");
  const word = packed.padStart(64, "0");
  const out = [];
  for (const [width, h] of [["packed", packed], ["uint256", word]]) {
    for (const [endian, b] of [["BE", Buffer.from(h, "hex")], ["LE", Buffer.from(h, "hex").reverse()]]) {
      out.push([width + endian, b]);
      out.push(["hex-" + width + endian, Buffer.from(b.toString("hex"))]);
    }
  }
  out.push(["hex-number", Buffer.from(hex)], ["decimal/JSON-number-or-string", Buffer.from(String(value))]);
  return out.map(([encoding, needle]) => ({ name, encoding, needle }));
}
export const scenarioValues = [
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  13,
  15,
  16,
  17,
  18,
  19,
  20,
  23,
  30,
  32,
  35,
  39,
  40,
  50,
  60,
  90,
  100,
  107,
  116,
  120,
  200,
  205,
  211,
  220,
  226,
  228,
  239,
  246,
  700,
  840,
  1000,
  1014,
  1975,
  1978,
  2000,
  100000,
  400000,
  500000,
  800000,
  1000000,
  1400000,
  1500000,
  2000000,
  3500000,
  5000000,
  9000000,
  18446744073709551615n,
];
const small = scenarioValues.flatMap((v) => patterns(String(v), BigInt(v)));
small.push(
  ...[true, false].map((v) => ({
    name: String(v),
    encoding: "JSON-boolean",
    needle: Buffer.from(String(v)),
  })),
);
const needles = Object.entries(markers).flatMap(([k, v]) => patterns(k, v));
export function scanner() {
  const surfaces = {}, hits = new Map(), missing = new Map();
  function scan(surface, ref, input) {
    const b = Buffer.isBuffer(input) ? input : Buffer.from(typeof input === "string" ? input : json(input));
    const s = surfaces[surface] ??= { records: 0, bytes: 0, matchingRecords: 0 };
    ++s.records;
    s.bytes += b.length;
    // ASCII fold only on text-like records. Binary records can contain upper/mixed-case ASCII too.
    const folded = Buffer.from(b);
    for (let i = 0; i < folded.length; i++) if (folded[i] >= 65 && folded[i] <= 70) folded[i] += 32;
    // For non-unique scenario amounts/booleans, retain presence per encoding and surface.
    // A repeated value in ABI padding, a counter or random ciphertext is ambiguous.
    let pending = missing.get(surface) ?? small;
    pending = pending.filter(({ encoding, needle }) =>
      !(encoding.startsWith("hex") ? folded : b).includes(needle)
    );
    missing.set(surface, pending);
    let matched = false;
    for (const { name, encoding, needle } of needles) {
      const data = encoding.startsWith("hex") ? folded : b;
      if (!data.includes(needle)) continue;
      matched = true;
      const key = [surface, name, encoding].join("/");
      const h = hits.get(key) ?? { surface, marker: name, encoding, records: 0, examples: [] };
      h.records++;
      if (h.examples.length < 3) h.examples.push(ref);
      hits.set(key, h);
    }
    if (matched) s.matchingRecords++;
  }
  return {
    scan,
    result: () => ({
      surfaces,
      hits: [...hits.values()],
      commonValuePresence: Object.fromEntries([...missing].map(([surface, left]) => {
        const present = {};
        for (const entry of small) {
          if (!left.includes(entry)) (present[entry.encoding] ??= []).push(entry.name);
        }
        return [surface, present];
      })),
    }),
  };
}
export function scanFile(s, file, label, ref) {
  if (fs.statSync(file).size <= 4 * 1024 * 1024) {
    s.scan(label, ref, fs.readFileSync(file));
    return;
  }
  const fd = fs.openSync(file, "r"), chunk = Buffer.alloc(4 * 1024 * 1024);
  let tail = Buffer.alloc(0), offset = 0;
  try {
    for (let n; (n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0;) {
      const data = Buffer.concat([tail, chunk.subarray(0, n)]);
      s.scan(label, ref + " @ " + (offset - tail.length), data);
      tail = Buffer.from(data.subarray(-128));
      offset += n;
    }
  } finally {
    fs.closeSync(fd);
  }
}
export function scanPublicMaterial(s, dir) {
  scanFile(s, path.join(dir, "public.json"), "ceremony public files", "public.json");
  for (const f of ["key_set.json", "server_key.bin", "public_key.bin"]) {
    scanFile(s, path.join(dir, "tfhe", f), "ceremony public files", f);
  }
}
export function scanTree(s, root, label, skip = () => false) {
  const omitted = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name), ref = path.relative(root, f);
      if (skip(ref) || e.isSymbolicLink()) {
        omitted.push(ref);
        continue;
      }
      if (e.isDirectory()) walk(f);
      else if (e.isFile()) scanFile(s, f, label, ref);
    }
  }
  walk(root);
  return omitted;
}
