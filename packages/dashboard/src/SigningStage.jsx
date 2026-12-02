// MIT · Copyright (c) 2026 Nivesh Gajengi
// "Signing in the background": every row is a real step of this session, read from this tab's own work,
// the Diana REST and EVM endpoints, or the pqcVerify precompile. Nothing here is simulated.
import { useEffect, useRef, useState } from "react";
import { decodeAbiParameters, decodeEventLog, decodeFunctionData, parseAbi } from "viem";
import { A, attestInput, dep, encryptInBrowser, pub, RELAYER, short } from "./lib/fhish.js";
import { inputPolicy } from "../../../deploy/web/payment/diana.mjs";

const REST = "https://api-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
// The explorer opens mainnet by default. Native and EVM hashes both resolve with the testnet parameter.
const link = hash => EXPLORER + hash + "?network=testnet";
const PQC_VERIFY = "0x0000000000000000000000000000000000000a01";
const pqcAbi = parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const bytes = hex => (hex.length - 2) / 2;
const b64bytes = text => atob(text).length;

export const TAG = {
  hybrid: ["pq", "post-quantum · ML-DSA-87 + secp256k1 hybrid"],
  pq: ["pq", "post-quantum · ML-DSA-87"],
  kem: ["pq", "post-quantum · ML-KEM-1024 + ML-DSA-87"],
  evm: ["classical", "classical · secp256k1"],
  browser: ["local", "in this tab · TFHE + classical pairing proof"],
};

export function useSigning() {
  const [steps, setSteps] = useState({});
  // Read the clock at the call, not in the updater: React may apply the update after a blocking WASM call.
  const begin = (key, label, tag) => { const now = performance.now(); setSteps(s => s[key]?.status === "done" ? s
    : { ...s, [key]: { ...s[key], label, tag, status: "active", detail: "", t0: s[key]?.t0 ?? now } }); };
  const done = (key, detail, hash, extra = {}) => { const now = performance.now(); setSteps(s => ({ ...s, [key]: { ...s[key], ...extra, status: "done", detail, hash,
    t0: s[key]?.t0 ?? now, t1: s[key]?.t1 ?? now } })); };
  const fail = (key, detail) => setSteps(s => s[key] ? { ...s, [key]: { ...s[key], status: "fail", detail } } : s);
  async function track(key, label, tag, fn) {
    begin(key, label, tag);
    try { return await fn(); } catch (e) { fail(key, e.shortMessage || e.message); throw e; }
  }
  return { steps, begin, done, fail, track };
}

// A native Diana transaction, read back from the chain's REST API.
export async function nativeProof(hash, type) {
  const r = await fetch(REST + "/cosmos/tx/v1beta1/txs/" + hash, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Error("Diana has not indexed native transaction " + short(hash) + " yet.");
  const d = await r.json();
  const message = d.tx.body.messages.find(m => !type || m["@type"] === type);
  const hybrid = d.tx.body.extension_options.find(e => e["@type"] === "/qorechain.pqc.v1.PQCHybridSignature");
  if (d.tx_response.code !== 0 || !message) throw Error("Unexpected native transaction " + short(hash));
  return { hash, message, height: Number(d.tx_response.height), time: d.tx_response.timestamp,
    pqBytes: hybrid && hybrid.algorithm_id === 1 ? b64bytes(hybrid.pqc_signature) : 0,
    classicalBytes: d.tx.signatures[0] ? b64bytes(d.tx.signatures[0]) : 0 };
}
export const windowProof = hash => nativeProof(hash, "/qorechain.pqc.v1.MsgOpenEVMWindow");
const hybridText = p => p.pqBytes ? "ML-DSA-87 " + p.pqBytes.toLocaleString() + " B + secp256k1 " + p.classicalBytes + " B" : "secp256k1 only";
export const windowText = w => "block " + w.height.toLocaleString() + " · " + hybridText(w) + " · " + Number(w.message.blocks).toLocaleString()
  + " blocks, " + w.message.max_txs + " EVM txs, " + w.message.allowed_targets.length + " contracts";

// Encrypt and prove in this tab, then have the gateway attest it. The attestation is checked here with the
// same pqcVerify precompile that FhishExecutor.verifyInput calls on chain.
export async function signedInput(value, user, app, sign, note = "", progress = () => {}) {
  const t = note ? note + " · " : "";
  const ciphertext = await sign.track("encrypt" + note, t + "Encrypting and proving in your browser", TAG.browser, async () => {
    progress("Encrypting and proving the amount in this browser…");
    const c = await encryptInBrowser(5, value, user, app);
    progress(`Encrypted ${c.bytes.toLocaleString()} bytes in ${c.ms} ms · ${short(c.hex, 10)}`);
    return c;
  });
  sign.done("encrypt" + note, ciphertext.bytes.toLocaleString() + " bytes · " + inputPolicy(dep));
  return sign.track("attest" + note, t + "Gateway attests the input", TAG.pq, async () => {
    const input = await attestInput({ ty: 5, list: ciphertext.hex, user, app });
    const [ctDigest, publicKey, signature] = decodeAbiParameters([{ type: "bytes32" }, { type: "bytes" }, { type: "bytes" }], input.proof);
    const digest = await pub.readContract({ address: dep.executor, abi: A.FhishExecutor, functionName: "inputAttestationDigest", args: [input.handle, ctDigest, user, app] });
    const ok = await pub.readContract({ address: PQC_VERIFY, abi: pqcAbi, functionName: "pqcVerify", args: [publicKey, signature, digest] });
    if (!ok) throw Error("pqcVerify rejected the gateway's ML-DSA-87 attestation.");
    progress(`ML-DSA-87 attestation · ${bytes(signature)} bytes · digest ${short(input.ctDigest, 10)}`);
    sign.done("attest" + note, bytes(signature).toLocaleString() + "-byte ML-DSA-87 signature · pqcVerify true");
    return input;
  });
}

// The coprocessor posts each result batch with an ML-DSA-87 signature. Wait for the batch holding `handle`,
// then check the posted signature against FhishSettlement.batchDigest with the pqcVerify precompile.
export async function batchSignature(handle, fromBlock) {
  let claim = null;
  for (const end = Date.now() + 10 * 60000; Date.now() < end && claim?.batchId == null; await wait(3500)) {
    const r = await fetch(RELAYER + "/handle/" + handle, { signal: AbortSignal.timeout(12000) }).catch(() => null);
    claim = r?.ok ? await r.json() : null;
  }
  if (claim?.batchId == null) throw Error("The coprocessor has not posted this batch yet.");
  const head = await pub.getBlockNumber();
  for (let from = BigInt(fromBlock); from <= head; from += 5000n) {
    const to = from + 4999n < head ? from + 4999n : head;
    const [event] = await pub.getContractEvents({ address: dep.settlement, abi: A.FhishSettlement, eventName: "BatchPosted", args: { batchId: BigInt(claim.batchId) }, fromBlock: from, toBlock: to });
    if (!event) continue;
    const tx = await pub.getTransaction({ hash: event.transactionHash });
    const [, , , publicKey, signature] = decodeFunctionData({ abi: A.FhishSettlement, data: tx.input }).args;
    const { batchId, fromSeq, toSeq, opsAcc, resultsRoot } = event.args;
    const digest = await pub.readContract({ address: dep.settlement, abi: A.FhishSettlement, functionName: "batchDigest", args: [batchId, fromSeq, toSeq, opsAcc, resultsRoot], blockNumber: event.blockNumber });
    const ok = await pub.readContract({ address: PQC_VERIFY, abi: pqcAbi, functionName: "pqcVerify", args: [publicKey, signature, digest] });
    if (!ok) throw Error("pqcVerify rejected batch " + claim.batchId + ".");
    return { batchId: claim.batchId, hash: event.transactionHash, block: Number(event.blockNumber), sigBytes: bytes(signature), ops: Number(toSeq - fromSeq) + 1 };
  }
  throw Error("Batch " + claim.batchId + " is not on chain yet.");
}
export const batchText = b => "batch " + b.batchId + " · " + b.ops + " results · " + b.sigBytes.toLocaleString() + "-byte signature · pqcVerify true";

// The first FHE result recorded by a transaction. Its batch carries this transaction's results.
export function firstResult(receipt) {
  for (const log of receipt.logs.filter(l => l.address.toLowerCase() === dep.executor.toLowerCase())) {
    try { const e = decodeEventLog({ abi: A.FhishExecutor, ...log }); if (e.eventName === "FheOp") return e.args.result; } catch {}
  }
  throw Error("No FHE result in transaction " + short(receipt.transactionHash));
}

// Auction and Trade: the service signs on the VPS and publishes each hash. Read each one back as it appears.
export function useServerSigning(view, sign, { action, actionLabel }) {
  const started = useRef(new Set());
  const once = (key, fn) => { if (started.current.has(key)) return; started.current.add(key); fn().catch(e => { started.current.delete(key); sign.fail(key, e.shortMessage || e.message); }); };
  const txs = view?.txs ?? {};
  useEffect(() => {
    if (!view) return;
    if (!txs.grant) sign.begin("grant", "Sponsor funds your account", TAG.hybrid);
    else once("grant", async () => { const p = await nativeProof(txs.grant, "/cosmos.bank.v1beta1.MsgSend"); sign.done("grant", "block " + p.height.toLocaleString() + " · " + hybridText(p), txs.grant); });
    if (txs.grant && !txs.window) sign.begin("window", "Opening your post-quantum EVM window", TAG.hybrid);
    if (txs.window) once("window", async () => { const w = await windowProof(txs.window); sign.done("window", windowText(w), txs.window, { window: w }); });
    if (txs.window && !txs.bind) sign.begin("bind", "Binding your seal key inside the window", TAG.evm);
    if (txs.bind) sign.done("bind", "ML-DSA-87 binding signature in calldata, checked by pqcVerify", txs.bind);
    if (txs.bind && !txs.operator) sign.begin("wrap", "Wrapping 0.01 QOR and approving the contract inside the window", TAG.evm);
    if (txs.operator) sign.done("wrap", "2 EVM transactions", txs.operator);
    if (view.state === "input_queued") sign.begin("evm", "Signing your " + actionLabel + " inside the window", TAG.evm);
    if (txs[action]) once("evm", async () => {
      sign.done("evm", "signed and broadcast by the demo service", txs[action]);
      const receipt = await sign.track("mined", "Broadcast → mined", TAG.evm, () => pub.getTransactionReceipt({ hash: txs[action] }));
      sign.done("mined", "block " + receipt.blockNumber.toLocaleString() + " · pqcVerify accepted the gateway attestation on chain", txs[action], { untimed: true });
      const batch = await sign.track("batch", "Coprocessor batch with your " + actionLabel, TAG.pq, () => batchSignature(firstResult(receipt), receipt.blockNumber));
      sign.done("batch", batchText(batch), batch.hash);
    });
  }, [view && JSON.stringify(txs), view?.state]);
}

const ORDER = ["grant", "window", "bind", "wrap", "encrypt", "attest", "encryptSize", "attestSize", "encryptPrice", "attestPrice", "evm", "mined", "batch", "reveal", "read", "open"];
// Only durations this tab actually waited through. A step that was already finished when it was seen shows none.
const elapsed = s => !s.untimed && s.t1 != null && s.t1 - s.t0 >= 50 ? ((s.t1 - s.t0) / 1000).toFixed(1) + " s" : "";

export function SigningStage({ sign, idle = "Each signature appears here as it happens, with its transaction and timing." }) {
  const rows = ORDER.filter(k => sign.steps[k]).map(k => [k, sign.steps[k]]);
  const w = sign.steps.window, doneCount = rows.filter(([, s]) => s.status === "done").length;
  return <div className="signing" aria-labelledby="signing-heading">
    <div className="signing-head"><h3 id="signing-heading">Signing in the background</h3>
      {rows.length > 0 && <span className="signing-count">{doneCount} of {rows.length} done</span>}</div>
    <p className="signing-legend"><em className="sig-pq">post-quantum</em> <em className="sig-classical">classical</em> <em className="sig-local">in this tab</em></p>
    {!rows.length && <p className="signing-empty">{idle}</p>}
    <ol className="signing-steps" aria-live="polite">{rows.map(([key, s]) => <li key={key} className={s.status}>
      <div className="sig-row"><strong>{s.label}</strong>{s.status === "done" && elapsed(s) && <span className="sig-time">{elapsed(s)}</span>}</div>
      <div className="sig-meta"><em className={TAG_CLASS(s.tag)}>{s.tag?.[1]}</em>
        {s.detail && <span>{s.detail}</span>}
        {s.hash && <a href={link(s.hash)} target="_blank" rel="noreferrer"><code>{short(s.hash, 6)}</code> ↗</a>}</div></li>)}
    </ol>
    {w?.status === "done" && <p className="window-proof">Your EVM transaction is signed with secp256k1 inside a window you opened with a post-quantum ML-DSA-87 signature. <a href={link(w.hash)} target="_blank" rel="noreferrer">Window transaction <code>{short(w.hash, 8)}</code> ↗</a></p>}
  </div>;
}
const TAG_CLASS = tag => "sig-" + (tag?.[0] ?? "local");
