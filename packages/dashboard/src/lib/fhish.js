// Everything the dashboard does with the chain, the relayer and the post-quantum crypto. All encryption and
// decryption happens in this browser tab: plaintext values never leave it.
import { inputPolicy } from "../../../../deploy/web/payment/diana.mjs";
import { createPublicClient, createWalletClient, custom, decodeAbiParameters, decodeEventLog, defineChain, encodeAbiParameters, hexToBytes, http, keccak256, toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { mldsa87 } from "@qorechain/pqc";
import { envelopeFromText, generateSealKeys, open as sealOpen, sealKeysFromSeed } from "@qorechain/qoreseal";
import { encrypt, fetchProofKeys, fetchPublicKey, inputProofScheme } from "../../../sdk/src/browser.js";
import abis from "../generated/abi.json";
import generated from "../generated/deployments.json";
import { combinePartials, mergePartials, leaf, verifyProof, OPS, SEAL_CHAIN, CHAIN_ID } from "../../../node/src/shared.mjs";

export { OPS };
const configuredNetwork = import.meta.env.VITE_FHISH_NETWORK ?? "local";
const openDiana = configuredNetwork === "local" && new URLSearchParams(location.search).get("network") === "diana";
export const NETWORK = openDiana ? "diana" : configuredNetwork;
export const dep = generated.deployments[NETWORK];
export const pubInfo = generated.public[NETWORK];
export const RPC = openDiana ? "https://evm-testnet.qore.host" : import.meta.env.VITE_FHISH_RPC ?? (NETWORK === "local" ? "http://127.0.0.1:8645" : "https://evm-testnet.qore.host");
export const RELAYER = openDiana ? "/api/fhish" : import.meta.env.VITE_FHISH_RELAYER ?? "http://127.0.0.1:8701";
export const NODES = [0, 1, 2].map((i) => openDiana ? `/api/fhish/node${i}` : import.meta.env[`VITE_FHISH_NODE${i}`] ?? `http://127.0.0.1:${8710 + i}`);
export const EXPLORER = NETWORK === "diana" ? "https://explore.qore.network" : null;
export const A = abis;

export const chain = defineChain({
  id: CHAIN_ID[NETWORK],
  name: NETWORK === "local" ? "Fhish devchain" : "qorechain-diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
export const pub = createPublicClient({ chain, transport: http(RPC, { batch: {batchSize:20} }), pollingInterval: 400, cacheTime: 0 });

// ---------------------------------------------------------------- accounts

const DEV_MNEMONIC = "test test test test test test test test test test test junk"; // public test mnemonic, local only
export const DEV_ACCOUNTS = NETWORK === "local" && dep ? [
  ["Alice", 5], ["Bob", 6], ["Agent", 8], ["Lender", 9],
].map(([name, i]) => ({ name, account: mnemonicToAccount(DEV_MNEMONIC, { addressIndex: i }) })) : [];

export function walletFor(account) {
  return createWalletClient({ chain, transport: http(RPC), account });
}

export async function injectedWallet() {
  if (!window.ethereum) throw new Error("No browser wallet found. Install QoreX (or another EVM wallet) and switch it to qorechain-diana.");
  const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
  return createWalletClient({ chain, transport: custom(window.ethereum), account: address });
}

// Post-quantum keys for this account, kept in this browser (demo storage; a wallet would hold them).
export function pqKeys(address) {
  const k = `fhish.pq.${NETWORK}.${address.toLowerCase()}`;
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem(k) ?? "null");
  } catch {}
  if (!s) {
    const mldsaSeed = crypto.getRandomValues(new Uint8Array(32));
    const seal = generateSealKeys();
    s = { mldsaSeed: toHex(mldsaSeed), sealSeed: toHex(seal.seed) };
    try {
      localStorage.setItem(k, JSON.stringify(s));
    } catch {}
  }
  return { mldsa: mldsa87.keygen(hexToBytes(s.mldsaSeed)), seal: sealKeysFromSeed(hexToBytes(s.sealSeed)) };
}

// ---------------------------------------------------------------- reads

export async function relayerStatus() {
  const get = async (u) => {
    try {
      const r = await fetch(`${u}/status`, { signal: AbortSignal.timeout(2500) });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  const [coprocessor, ...nodes] = await Promise.all([get(RELAYER), ...NODES.map(get)]);
  return { coprocessor, nodes };
}

export async function logs(address, abi, name, head = null) {
  const event = abi.find((x) => x.type === "event" && x.name === name);
  const end = head ?? await pub.getBlockNumber();
  const events = [];
  for (let from = BigInt(dep.deployedAt); from <= end; from += 5000n) {
    const to = from + 4999n;
    events.push(...await pub.getLogs({ address, event, fromBlock: from, toBlock: to < end ? to : end, strict: true }));
  }
  return events;
}

export async function chainIndex() {
  const head = await pub.getBlockNumber();
  const [posted, leavesLogs, opLogs] = await Promise.all([
    logs(dep.settlement, A.FhishSettlement, "BatchPosted", head),
    logs(dep.settlement, A.FhishSettlement, "BatchLeaves", head),
    logs(dep.executor, A.FhishExecutor, "FheOp", head),
  ]);
  const batches = await Promise.all(posted.map(async (p) => {
    const id = Number(p.args.batchId);
    const l = leavesLogs.find((x) => Number(x.args.batchId) === id);
    const b = await pub.readContract({ address: dep.settlement, abi: A.FhishSettlement, functionName: "batches", blockNumber: head, args: [BigInt(id)] });
    const status = ["None", "Pending", "Challenged", "Invalid"][b[6]];
    return {
      id, fromSeq: Number(p.args.fromSeq), toSeq: Number(p.args.toSeq), root: p.args.resultsRoot, finalAt: Number(p.args.finalAt), status,
      final: status === "Pending" && head >= p.args.finalAt, block: Number(p.blockNumber), tx: p.transactionHash,
      leaves: l.args.results.map((r, i) => ({ seq: Number(p.args.fromSeq) + i, result: r, digest: l.args.digests[i] })),
    };
  }));
  const ops = opLogs.map((o) => ({ seq: Number(o.args.seq), op: OPS[o.args.op], a: o.args.a, b: o.args.b, c: o.args.c, result: o.args.result, caller: o.args.caller, block: Number(o.blockNumber), tx: o.transactionHash }));
  ops.sort((x, y) => x.seq - y.seq);
  return { batches, ops, head: Number(head) };
}

export function claimFor(index, handle) {
  const op = index.ops.find((o) => o.result === handle);
  if (!op) return null;
  for (let i = index.batches.length - 1; i >= 0; i--) {
    const b = index.batches[i];
    if (b.status === "Invalid" || op.seq < b.fromSeq || op.seq > b.toSeq) continue;
    const k = op.seq - b.fromSeq;
    const leaves = b.leaves.map((l) => leaf(l.seq, l.result, l.digest));
    const proof = [];
    let level = leaves;
    let idx = k;
    while (level.length > 1) {
      if (idx % 2 === 1) proof.push(level[idx - 1]);
      else if (idx + 1 < level.length) proof.push(level[idx + 1]);
      const next = [];
      for (let j = 0; j < level.length; j += 2) next.push(j + 1 < level.length ? pairOf(level[j], level[j + 1]) : level[j]);
      level = next;
      idx = Math.floor(idx / 2);
    }
    return { op, batch: b, digest: b.leaves[k].digest, proof, proofOk: verifyProof(proof, b.root, leaves[k]) };
  }
  return { op, batch: null };
}
const pairOf = (a, b) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }], BigInt(a) < BigInt(b) ? [a, b] : [b, a]));

export async function receipts() {
  return (await logs(dep.oracle, A.FhishDecryptionOracle, "DecryptionSettled")).map((l) => ({ ...l.args, tx: l.transactionHash, block: Number(l.blockNumber) }));
}

export async function challenges() {
  const n = await pub.readContract({ address: dep.settlement, abi: A.FhishSettlement, functionName: "challengeCount" });
  const out = [];
  for (let i = 0n; i < n; i++) {
    const c = await pub.readContract({ address: dep.settlement, abi: A.FhishSettlement, functionName: "challenges", args: [i] });
    out.push({ id: Number(i), batchId: Number(c[0]), seq: Number(c[1]), challenger: c[4], resolved: c[6], fraud: c[7] });
  }
  return out;
}

// ---------------------------------------------------------------- browser FHE

let inputKeys;
export async function encryptInBrowser(ty, value, user, app) {
  const scheme = dep.inputProofScheme ?? "legacy";
  if (scheme !== "legacy" && scheme !== inputProofScheme) throw Error("Unknown deployment input scheme");
  const proven = scheme === inputProofScheme;
  inputKeys ??= (proven ? fetchProofKeys(RELAYER, dep) : fetchPublicKey(RELAYER).then(publicKey => ({publicKey})))
    .catch(error => { inputKeys = undefined; throw error; });
  const {publicKey, crsBytes} = await inputKeys;
  const start = performance.now();
  const context = {ty, user, app, executor:dep.executor, chainId:dep.chainId};
  const hex = await encrypt(publicKey, ty === 0 ? Boolean(value) : BigInt(value), proven ? {crsBytes, context} : undefined);
  return {hex, bytes:(hex.length - 2) / 2, ms:Math.round(performance.now() - start)};
}

export async function attestInput({ ty, list, user, app }) {
  const r = await fetch(`${RELAYER}/input`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ty, list, user, app, scheme: dep.inputProofScheme ?? "legacy" }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`the relayer refused the input: ${j.error}`);
  return j;
}

export async function encryptAndAttest(value, user, app, step) {
  step(dep.inputProofScheme === inputProofScheme ? "Encrypting and proving the amount in this browser…" : "Encrypting in this browser with TFHE WASM…");
  const ciphertext = await encryptInBrowser(5, value, user, app);
  step(`Encrypted ${ciphertext.bytes.toLocaleString()} bytes in ${ciphertext.ms} ms · ${short(ciphertext.hex, 10)}`);
  const input = await attestInput({ ty: 5, list: ciphertext.hex, user, app });
  const [, , signature] = decodeAbiParameters([{ type: "bytes32" }, { type: "bytes" }, { type: "bytes" }], input.proof);
  step(inputPolicy(dep));
  step(`ML-DSA-87 attestation · ${(signature.length - 2) / 2} bytes · digest ${short(input.ctDigest, 10)}`);
  return input;
}

// ---------------------------------------------------------------- transactions

export async function send(wallet, address, abi, functionName, args = [], value) {
  const call = {address, abi, functionName, args, value};
  // QoreX estimates its own call and can open a scoped window during approval.
  let gas;
  if (wallet.key !== "qorex") {
    gas = NETWORK === "diana" ? (await pub.estimateContractGas({...call, account:wallet.account})) * 12n / 10n + 5000n : 12_000_000n;
  }
  const hash = await wallet.writeContract({ ...call, gas });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${functionName} reverted (${hash.slice(0, 10)}…)`);
  return rc;
}

export async function ensureSealKey(wallet, onStep = () => {}) {
  const me = wallet.account.address;
  const { mldsa, seal } = pqKeys(me);
  const kemHash = keccak256(toHex(seal.mlkemPublicKey));
  const reg = await pub.readContract({ address: dep.sealKeys, abi: A.SealKeyRegistry, functionName: "kemKeyHash", args: [me] });
  if (reg === kemHash) return { mldsa, seal, fresh: false };
  if (NETWORK === "local") {
    onStep("register this browser's ML-DSA-87 key as the account's post-quantum key (devchain stand-in for MsgRegisterPQCKey)");
    const pop = mldsa87.sign(mldsa.secretKey, new TextEncoder().encode(`qorechain-pqc-register|${CHAIN_ID.local}|${me.toLowerCase()}`));
    await pub.request({ method: "qore_devRegisterPqcKey", params: [me, toHex(mldsa.publicKey), toHex(pop)] });
  }
  onStep("bind a QoreSeal key (ML-KEM-1024 + X25519) to that ML-DSA-87 key on chain");
  const x = toHex(seal.x25519PublicKey);
  const d = await pub.readContract({ address: dep.sealKeys, abi: A.SealKeyRegistry, functionName: "bindingDigest", args: [me, kemHash, x] });
  const sig = toHex(mldsa87.sign(mldsa.secretKey, hexToBytes(d)));
  await send(wallet, dep.sealKeys, A.SealKeyRegistry, "register", [toHex(seal.mlkemPublicKey), x, toHex(mldsa.publicKey), sig]);
  return { mldsa, seal, fresh: true };
}

/** Ask on chain, collect two nodes' sealed partials, verify their ML-DSA-87 signatures, open with ML-KEM, combine. */
export async function revealInBrowser(wallet, handle, onStep = () => {}) {
  const me = wallet.account.address;
  const { seal } = await ensureSealKey(wallet, onStep);
  onStep("request a user decryption on chain (the contract checks you may read this value)");
  const rc = await send(wallet, dep.oracle, A.FhishDecryptionOracle, "requestUserDecryption", [handle]);
  return openSealedReceipt(me, handle, seal, rc, onStep);
}

export async function openSealedReceipt(me, handle, seal, rc, onStep = () => {}) {
  const ev = A.FhishDecryptionOracle.find((x) => x.type === "event" && x.name === "UserDecryptionRequested");
  const id = rc.logs.map((l) => { try { return decodeEventLog({ abi: [ev], ...l }); } catch { return null; } }).find(e => e?.args.user.toLowerCase() === me.toLowerCase() && e.args.handle === handle)?.args.id;
  if (id == null) throw new Error("Missing private read event for this account and handle.");
  const answers = [];
  for (const [i, url] of NODES.entries()) {
    onStep(`Request #${id} · contacting node ${i} for a sealed partial…`);
    try {
      const r = await fetch(`${url}/user-decrypt`, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(12000), body: JSON.stringify({ id: id.toString() }) });
      const a = await r.json();
      if (!r.ok) throw new Error(a.error);
      const envelope = envelopeFromText(a.envelope);
      if (keccak256(a.mldsaPublicKey) !== pubInfo.nodes[a.node].mldsaKeyHash) throw new Error("not a committee key");
      const d = keccak256(encodeAbiParameters(
        [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }],
        ["FHISH_USERDEC_V1", BigInt(CHAIN_ID[NETWORK]), dep.oracle, id, keccak256(envelope)],
      ));
      if (!mldsa87.verify(hexToBytes(a.mldsaPublicKey), hexToBytes(d), hexToBytes(a.signature))) throw new Error("bad ML-DSA-87 signature");
      const plain = sealOpen({ chainId: SEAL_CHAIN[NETWORK], purpose: "fhish-user-decrypt", envelope, keys: seal, aad: new TextEncoder().encode(`${id}|${handle}|${me.toLowerCase()}`) });
      const answer = JSON.parse(new TextDecoder().decode(plain));
      if (answer.node !== a.node || answer.handle !== handle || answer.requestId !== String(id) || answers.some(x => x.node === a.node)) {
        throw new Error("unexpected sealed response");
      }
      answers.push(answer);
      onStep(`Node ${i} · verified ${(a.signature.length - 2) / 2}-byte ML-DSA-87 signature · opened ${envelope.length.toLocaleString()}-byte ML-KEM-1024 envelope ${short(d)} (signed digest)`);
    } catch (e) {
      onStep(`node ${i}: ${e.message}`);
    }
  }
  const byShare = mergePartials(answers);
  if (answers.some(a => a.digest !== answers[0].digest || JSON.stringify(a.bodies) !== JSON.stringify(answers[0].bodies))) {
    throw new Error("nodes disagree on the ciphertext");
  }
  onStep("combine the partials here: b − Σ⟨a, sⱼ⟩, decode each block");
  return { value: combinePartials(answers[0], byShare), nodes: answers.map((a) => a.node), digest: answers[0].digest };
}

export const short = (h, n = 6) => (h ? `${h.slice(0, n + 2)}…${h.slice(-4)}` : "—");
export const fmtQor = (units) => {
  const fraction = (units % 1000000n).toString().padStart(6, "0").replace(/0+$/, "");
  return (units / 1000000n).toLocaleString() + (fraction ? `.${fraction}` : "");
};
