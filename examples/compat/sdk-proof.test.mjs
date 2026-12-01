// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { createRequire } from "node:module";
import test from "node:test";
import { proveInBrowser } from "./browser.mjs";
import { encrypt, fetchProofKeys } from "../../packages/sdk/src/node.js";
import { inputProofDomain, inputProofScheme } from "../../packages/sdk/src/input-domain.js";

const require = createRequire(new URL("../../packages/sdk/package.json", import.meta.url));
const wasm = require("node-tfhe");
const {hexToBytes, keccak256} = require("viem");
const address = n => "0x" + n.toString(16).padStart(40, "0");
const limit = 1n << 30n;

test("Chromium proves and the published Node TFHE verifier checks the account and contract", async () => {
  const config = wasm.TfheConfigBuilder.with_custom_parameters(new wasm.ShortintParameters(
    wasm.ShortintParametersName.PARAM_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
  )).use_dedicated_compact_public_key_parameters(new wasm.ShortintCompactPublicKeyEncryptionParameters(
    wasm.ShortintCompactPublicKeyEncryptionParametersName.PARAM_PKE_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
  )).build();
  const client = wasm.TfheClientKey.generate(config);
  const key = wasm.TfheCompactPublicKey.new(client);
  const crs = wasm.CompactPkeCrs.from_config(config, 64);
  const pkBytes = key.safe_serialize(limit);
  const crsBytes = crs.safe_serialize(limit);
  const endpoint = http.createServer((request, response) => {
    if (request.url === "/keys/public") return response.end(pkBytes);
    if (request.url === "/keys/crs") return response.end(crsBytes);
    response.writeHead(404).end();
  }).listen(0, "127.0.0.1");
  try {
    await once(endpoint, "listening");
    const url = "http://127.0.0.1:" + endpoint.address().port;
    const context = {chainId:98000, executor:address(1), user:address(2), app:address(3), ty:5};
    const deployment = {inputProofScheme, inputKeyHash:keccak256(pkBytes), inputCrsHash:keccak256(crsBytes)};
    await assert.rejects(fetchProofKeys(url, {...deployment, inputCrsHash:deployment.inputKeyHash}), /differs/);
    const bytes = await proveInBrowser(url, context, 7n, deployment);
    const list = wasm.ProvenCompactCiphertextList.safe_deserialize(hexToBytes(bytes), 1n << 20n);
    assert.equal(list.len(), 1);
    wasm.set_server_key(wasm.TfheServerKey.new(client));
    const verify = domain => list.verify_and_expand(crs, key, hexToBytes(inputProofDomain(domain)));
    for (const changed of [{user:address(4)}, {app:address(4)}, {executor:address(4)}, {chainId:9800}, {ty:0}]) {
      assert.throws(() => verify({...context, ...changed}));
    }
    const ordinary = await encrypt(pkBytes, 7n);
    assert.throws(() => wasm.ProvenCompactCiphertextList.safe_deserialize(hexToBytes(ordinary), 1n << 20n));
    assert.equal(verify(context).get_uint64(0).decrypt(client), 7n);
  } finally {
    endpoint.closeAllConnections();
    await new Promise(resolve => endpoint.close(resolve));
    crs.free();
    key.free();
    client.free();
    config.free();
  }
});
