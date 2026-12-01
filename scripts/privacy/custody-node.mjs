// Run in the role's own filesystem namespace. Output contains only public measurements.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import { createRequire } from "node:module";
import { nodeSealKeys, openNodeShares } from "../../packages/node/src/custody.mjs";
import { SEAL_CHAIN } from "../../packages/node/src/shared.mjs";
import { Engine } from "../../packages/node/src/lib.mjs";
const require = createRequire(new URL("../../packages/node/package.json", import.meta.url));
const { open, parseEnvelope, generateSealKeys } = require("@qorechain/qoreseal");
const { keccak256, toHex } = require("viem");

const [network, role, root, mode] = process.argv.slice(2);
assert.match(role, /^node[012]$/);
const index = Number(role.slice(-1)), dir = path.join(root, "keys", role);
const keys = nodeSealKeys(dir);
if (mode === "--reject-sibling") {
  const sender = process.argv[6];
  assert.match(sender,/^node[012]$/);
  assert.notEqual(sender,role);
  const envelope = fs.readFileSync(0);
  assert.equal(parseEnvelope(envelope).mode,"hybrid");
  assert.throws(() => open({chainId:SEAL_CHAIN[network], purpose:"fhish-key-shares", envelope, keys, aad:new TextEncoder().encode(sender)}));
  console.log(JSON.stringify({role,rejected:sender}));
  process.exit(0);
}
const envelope = parseEnvelope(fs.readFileSync(path.join(dir, "shares.sealed")));
assert.equal(envelope.mode, "hybrid");
assert.equal(envelope.entries.length, 1);
assert.equal(envelope.entries[0].mlkemCiphertext.length, 1568);
assert.throws(() => openNodeShares(network, index, dir, generateSealKeys()));
const legacy = path.join(dir, "shares.json");
const hadPlaintext = fs.existsSync(legacy);
const bytes = openNodeShares(network, index, dir, keys);
try {
  if (hadPlaintext && mode === "--remove-legacy") {
    const old = fs.readFileSync(legacy);
    try { assert.ok(old.length === bytes.length && timingSafeEqual(old, bytes), "Sealed and legacy bundles differ"); }
    finally { old.fill(0); }
    fs.unlinkSync(legacy);
  }
  assert.ok(!fs.existsSync(legacy));
  const engine = new Engine({keys: path.join(root, "keys/tfhe"), store: path.join(root,role,"ct"), lazy:true, nodeIndex:index});
  try { await engine.start(bytes); assert.equal((await engine.request({cmd:"ping"})).ok, true); }
  finally { engine.stop(); }
} finally { bytes.fill(0); }
const others = [0,1,2].filter(n => n !== index && fs.existsSync(path.join(root,"keys","node" + n)));
if (mode === "--isolated") assert.deepEqual(others, []);
console.log(JSON.stringify({role, kemPublicKeyHash:keccak256(toHex(keys.mlkemPublicKey)), recipientCount:1, mlkemCiphertextBytes:1568,
  wrongKeyRejected:true, engineValidatedBundle:true, removedLegacyPlaintext:hadPlaintext, plaintextPresent:false, siblingKeyDirectories:others}));
