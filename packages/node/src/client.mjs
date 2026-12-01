// Fhish client SDK: what a user (or an app's backend acting for its user) needs.
//
//   encrypt        a value under the network's public key, locally (the plaintext never leaves this machine)
//   submitInput    hand the ciphertext to the coprocessor gateway; get the handle and its ML-DSA-87 attestation
//   registerSealKey bind a QoreSeal key (ML-KEM-1024 + X25519) to the account's ML-DSA-87 key on chain
//   userDecrypt    ask on chain, collect two sealed partial sets from decryption nodes, open, verify, combine
import { execFileSync } from "node:child_process";
import path from "node:path";
import { encodeAbiParameters, hexToBytes, keccak256, toHex } from "viem";
import { open as sealOpen, envelopeFromText } from "@qorechain/qoreseal";
import { ROOT, abi, combinePartials, engineBinary, verifyDigest, signDigest } from "./lib.mjs";

import { inputProofDomain, inputProofScheme, mergePartials } from "./shared.mjs";

const SEAL_CHAIN = { local: "fhish-devchain", diana: "qorechain-diana" };
const CHAIN_ID = { local: 98000, diana: 9800 };

export function encrypt(network, ty, value) {
  const keys = path.join(ROOT, ".data", network, "keys", "tfhe");
  return "0x" + execFileSync(engineBinary(), ["encrypt", "--keys", keys, "--ty", String(ty), "--value", BigInt(value).toString()], { encoding: "utf8", maxBuffer: 64 << 20 }).trim();
}

/**
 * Encrypt with Zama's tfhe WASM (the same build the browser runs) under the network public key served by the
 * relayer. `wasm` is the `tfhe` (browser) or `node-tfhe` (Node) module, already initialised.
 */
export async function encryptWasm(wasm, publicKeyBytes, ty, value, proofParameters) {
  const LIMIT = 1n << 30n;
  const pk = wasm.TfheCompactPublicKey.safe_deserialize(publicKeyBytes, LIMIT);
  let builder;
  let list, crs;
  try {
    builder = wasm.CompactCiphertextList.builder(pk);
    if (ty === 0) builder.push_boolean(Boolean(value));
    else builder.push_u64(BigInt(value));
    if (proofParameters) {
      crs = wasm.CompactPkeCrs.safe_deserialize(proofParameters.crsBytes, LIMIT);
      list = builder.build_with_proof_packed(crs, hexToBytes(inputProofDomain({...proofParameters.context, ty})), wasm.ZkComputeLoad.Verify);
    } else {
      list = builder.build();
    }
    return "0x" + Buffer.from(list.safe_serialize(LIMIT)).toString("hex");
  } finally {
    list?.free();
    builder?.free();
    crs?.free();
    pk.free();
  }
}

export async function fetchPublicKey(relayerUrl) {
  const r = await fetch(`${relayerUrl}/keys/public`);
  if (!r.ok) throw new Error(`relayer has no public key (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
}

export async function inputEncryptor(wasm, relayer, deployment) {
  const key = await fetchPublicKey(relayer);
  const scheme = deployment.inputProofScheme ?? "legacy";
  if (scheme === "legacy") return (ty, value) => encryptWasm(wasm, key, ty, value);
  if (scheme !== inputProofScheme) throw new Error("Unknown input proof scheme");
  const res = await fetch(relayer + "/keys/crs");
  if (!res.ok) throw new Error("Missing input proof CRS");
  const crsBytes = new Uint8Array(await res.arrayBuffer());
  if (keccak256(key) !== deployment.inputKeyHash || keccak256(crsBytes) !== deployment.inputCrsHash)
    throw new Error("Input key or CRS differs from deployment");
  return (ty, value, user, app) => encryptWasm(wasm, key, ty, value, {
    crsBytes, context: {chainId:deployment.chainId, executor:deployment.executor, user, app}
  });
}

export async function submitInput(coprocessorUrl, { ty, list, user, app, scheme = inputProofScheme }) {
  const r = await fetch(`${coprocessorUrl}/input`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ty, list, user, app, scheme }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`coprocessor refused the input: ${j.error}`);
  return j;
}

export async function registerSealKey({ pub, wallet, dep, sealKeys, mldsa }) {
  const reg = abi("SealKeyRegistry");
  const kemHash = keccak256(toHex(sealKeys.mlkemPublicKey));
  const x = toHex(sealKeys.x25519PublicKey);
  const d = await pub.readContract({ address: dep.sealKeys, abi: reg, functionName: "bindingDigest", args: [wallet.account.address, kemHash, x] });
  const hash = await wallet.writeContract({
    address: dep.sealKeys, abi: reg, functionName: "register",
    args: [toHex(sealKeys.mlkemPublicKey), x, toHex(mldsa.publicKey), signDigest(mldsa.secretKey, d)], gas: 2_000_000n,
  });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`seal key registration reverted (${hash})`);
  return rc;
}

/** Decrypt a handle the account is allowed on. Only this account can open the nodes' answers. */
export async function userDecrypt({ network, pub, wallet, dep, handle, sealKeys, nodeUrls, committeeKeyHashes }) {
  const or = abi("FhishDecryptionOracle");
  const hash = await wallet.writeContract({ address: dep.oracle, abi: or, functionName: "requestUserDecryption", args: [handle], gas: 500_000n });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`requestUserDecryption reverted (${hash})`);
  return openDelivery({ network, pub, wallet, dep, handle, sealKeys, nodeUrls, committeeKeyHashes, receipt: rc });
}

/** Collect and verify the sealed replies to an already mined oracle request, including app-scoped audit reads. */
export async function openDelivery({ network, wallet, dep, handle, sealKeys, nodeUrls, committeeKeyHashes, receipt: rc }) {
  const or = abi("FhishDecryptionOracle");
  const ev = or.find((x) => x.type === "event" && x.name === "UserDecryptionRequested");
  const { decodeEventLog } = await import("viem");
  const id = rc.logs.filter((l) => l.address.toLowerCase() === dep.oracle.toLowerCase()).map((l) => { try { return decodeEventLog({ abi: [ev], ...l }); } catch { return null; } }).find(Boolean).args.id;

  const envelopes = [];
  const answers = [];
  const errors = [];
  for (const url of nodeUrls) {
    try {
      const r = await fetch(`${url}/user-decrypt`, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(12000), body: JSON.stringify({ id: id.toString() }) });
      const a = await r.json();
      if (!r.ok) {
        errors.push(`${url}: ${a.error}`);
        continue;
      }
      const envelope = envelopeFromText(a.envelope);
      const envDigest = keccak256(encodeAbiParameters(
        [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }],
        ["FHISH_USERDEC_V1", BigInt(CHAIN_ID[network]), dep.oracle, id, keccak256(envelope)],
      ));
      if (keccak256(a.mldsaPublicKey) !== committeeKeyHashes[a.node]) { errors.push(`${url}: not a committee key`); continue; }
      if (!verifyDigest(a.mldsaPublicKey, envDigest, a.signature)) { errors.push(`${url}: bad ML-DSA-87 signature on the envelope`); continue; }
      const plain = sealOpen({ chainId: SEAL_CHAIN[network], purpose: "fhish-user-decrypt", envelope, keys: sealKeys, aad: new TextEncoder().encode(`${id}|${handle}|${wallet.account.address.toLowerCase()}`) });
      const answer = JSON.parse(new TextDecoder().decode(plain));
      if (answer.node !== a.node || answer.handle !== handle || answer.requestId !== String(id) || envelopes.some(e => e.node === a.node)) throw new Error("unexpected sealed response");
      answers.push(answer);
      envelopes.push({ node: a.node, envelopeHash: keccak256(envelope), publicKey: a.mldsaPublicKey, signature: a.signature });
    } catch (e) {
      errors.push(`${url}: ${e.message}`); // try the next node
    }
  }
  if (answers.length < 2) throw new Error(`only ${answers.length} node(s) answered (two are needed to cover the three key shares): ${errors.join("; ")}`);
  const byShare = mergePartials(answers);
  const first = answers[0];
  if (answers.some((a) => a.digest !== first.digest || JSON.stringify(a.bodies) !== JSON.stringify(first.bodies))) throw new Error("nodes disagree on the ciphertext");
  return { requestId: id, value: combinePartials(first, byShare), digest: first.digest, nodes: answers.map((a) => a.node), tx: rc.transactionHash, envelopes };
}
