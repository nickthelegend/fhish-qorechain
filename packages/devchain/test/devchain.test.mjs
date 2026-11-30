// The devchain's precompiles against real ML-DSA-87 (no mocks), plus the live qorechain-diana precompile when FHISH_LIVE=1.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mldsa87 } from "@qorechain/pqc";
import { createPublicClient, createWalletClient, http, parseAbi, toHex, defineChain } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { startDevchain, PQC_VERIFY, PQC_KEY_STATUS } from "../src/server.mjs";

const abi = parseAbi([
  "function pqcVerify(bytes,bytes,bytes) view returns (bool)",
  "function pqcKeyStatus(address) view returns (bool,uint8,bytes,bool)",
]);
const kp = mldsa87.keygen(new Uint8Array(32).fill(7));
const msg = new TextEncoder().encode("fhish batch");
const sig = mldsa87.sign(kp.secretKey, msg);
let dev, client;

before(async () => {
  dev = await startDevchain({ port: 8745 });
  client = createPublicClient({ transport: http("http://127.0.0.1:8745") });
});
after(() => dev.close());

test("pqcVerify accepts a valid ML-DSA-87 signature and rejects a tampered message or key", async () => {
  const call = (pk, s, m) => client.readContract({ address: PQC_VERIFY, abi, functionName: "pqcVerify", args: [toHex(pk), toHex(s), toHex(m)] });
  assert.equal(await call(kp.publicKey, sig, msg), true);
  assert.equal(await call(kp.publicKey, sig, new TextEncoder().encode("fhish batcH")), false);
  const other = mldsa87.keygen(new Uint8Array(32).fill(8));
  assert.equal(await call(other.publicKey, sig, msg), false);
  assert.equal(await call(kp.publicKey.slice(0, 100), sig, msg), false); // malformed -> false, never a throw
});

test("pqcKeyStatus reports a key only after a valid proof of possession", async () => {
  const who = "0x00000000000000000000000000000000000000aa";
  const status = () => client.readContract({ address: PQC_KEY_STATUS, abi, functionName: "pqcKeyStatus", args: [who] });
  assert.deepEqual(await status(), [false, 0, "0x", false]);
  const bad = mldsa87.sign(kp.secretKey, new TextEncoder().encode("wrong"));
  await assert.rejects(client.request({ method: "qore_devRegisterPqcKey", params: [who, toHex(kp.publicKey), toHex(bad)] }));
  const pop = mldsa87.sign(kp.secretKey, new TextEncoder().encode(`qorechain-pqc-register|98000|${who}`));
  await client.request({ method: "qore_devRegisterPqcKey", params: [who, toHex(kp.publicKey), toHex(pop)] });
  const [registered, alg, pk, proven] = await status();
  assert.equal(registered, true);
  assert.equal(alg, 1);
  assert.equal(pk, toHex(kp.publicKey));
  assert.equal(proven, true);
});

test("a signed EIP-1559 transfer is mined with a receipt", async () => {
  const chain = defineChain({ id: 98000, name: "fhish-devchain", nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8745"] } } });
  const wallet = createWalletClient({ account: mnemonicToAccount("test test test test test test test test test test test junk"), chain, transport: http() });
  const to = "0x00000000000000000000000000000000000000bb";
  const hash = await wallet.sendTransaction({ to, value: 123n });
  const r = await client.waitForTransactionReceipt({ hash });
  assert.equal(r.status, "success");
  assert.equal(await client.getBalance({ address: to }), 123n);
});

test("live: qorechain-diana's precompile accepts the same @qorechain/pqc signature", { skip: process.env.FHISH_LIVE !== "1" && "set FHISH_LIVE=1 (reads the public testnet RPC, no funds needed)" }, async () => {
  const live = createPublicClient({ transport: http("https://evm-testnet.qore.host") });
  const call = (m) => live.readContract({ address: PQC_VERIFY, abi, functionName: "pqcVerify", args: [toHex(kp.publicKey), toHex(sig), toHex(m)] });
  assert.equal(await call(msg), true);
  assert.equal(await call(new TextEncoder().encode("fhish batcH")), false);
});
