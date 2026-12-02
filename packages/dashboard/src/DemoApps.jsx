import { useEffect, useRef, useState } from "react";
import { toHex } from "viem";
import { generateSealKeys } from "@qorechain/qoreseal";
import { dep, encryptAndAttest, fmtQor, openSealedReceipt, pub, RELAYER, short } from "./lib/fhish.js";
import { provenInputLabel } from "../../../deploy/web/payment/diana.mjs";
import "./demo-pay.css";

const api = "https://fhish-demo.201-18-198-162.sslip.io";
const explorer = "https://explore.qore.network";
// The explorer opens mainnet by default. EVM hashes resolve only with the testnet parameter.
export const testnet = "?network=testnet";
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const blockSeconds = 1.46;

export async function request(session, path, data = {}) {
  const response = await fetch(api + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.credential }, body: JSON.stringify(data), signal: AbortSignal.timeout(90000) });
  const result = await response.json().catch(() => ({ error: "Demo service unavailable." }));
  if (!response.ok) throw Error(result.error || "Demo service unavailable.");
  if (result.chainId !== 9800) throw Error("Demo service answered for another chain.");
  return result;
}

// Amounts use six decimals, like the token contracts.
export function units(text, max, label) {
  if (!/^\d+(?:\.\d{1,6})?$/.test(text)) throw Error("Enter " + label + " with up to six decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const value = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  if (value < 1n || value > max) throw Error("Enter " + label + " from 0.000001 to " + fmtQor(max) + ".");
  return value;
}

export function Tx({ hash, native, children }) {
  if (!hash) return <span>{children ?? "Waiting"}</span>;
  return <a href={explorer + "/tx/" + hash + testnet} target="_blank" rel="noreferrer"><code>{children ?? short(hash, 8)}</code></a>;
}

// One polling loop per tab. The browser keeps the credential and the seal key; the service keeps the signer.
export function useAppSession(kind) {
  const state = useRef(null), running = useRef(false);
  const [view, setView] = useState(null), [busy, setBusy] = useState(""), [error, setError] = useState(""), [head, setHead] = useState(null);
  async function run(label, fn) {
    if (running.current) return;
    running.current = true; setBusy(label); setError("");
    try { await fn(); } catch (e) { setError(e.shortMessage || e.message); }
    finally { running.current = false; setBusy(""); }
  }
  async function start() {
    state.current ??= { credential: toHex(crypto.getRandomValues(new Uint8Array(32))).slice(2), seal: generateSealKeys(), clicked: new Date().toISOString() };
    const s = state.current;
    setView(await request(s, "/" + kind + "/session", { kem: toHex(s.seal.mlkemPublicKey), xkey: toHex(s.seal.x25519PublicKey) }));
  }
  const live = view && !["done", "failed", "expired"].includes(view.state);
  useEffect(() => {
    if (!view || !state.current) return;
    let stop = false;
    (async () => {
      while (!stop) {
        await wait(live ? 4000 : 15000);
        if (stop) break;
        try {
          setHead(Number(await pub.getBlockNumber()));
          if (live) setView(await request(state.current, "/" + kind + "/state"));
        } catch (e) { if (!stop) setError(e.message); }
        if (!live) break;
      }
    })();
    return () => { stop = true; };
  }, [kind, live, view && view.state]);
  return { state, view, setView, busy, error, setError, run, start, head, refresh: async () => setView(await request(state.current, "/" + kind + "/state")) };
}

export async function finalClaim(handle, update, key) {
  const until = Date.now() + 15 * 60 * 1000;
  while (Date.now() < until) {
    const r = await fetch(RELAYER + "/handle/" + handle, { signal: AbortSignal.timeout(12000) }).catch(() => null);
    const claim = r?.ok && await r.json();
    if (claim?.postedDigest) {
      update(key, "Batch " + claim.batchId + " posted · waiting for the challenge window");
      const { A } = await import("./lib/fhish.js");
      const args = [BigInt(claim.batchId), BigInt(claim.seq), handle, claim.postedDigest, claim.proof];
      if (await pub.readContract({ address: dep.settlement, abi: A.FhishSettlement, functionName: "verifyResult", args })) return claim;
    }
    await wait(4000);
  }
  throw Error("The batch is still pending. Reload the state to check finality again.");
}

// Open each private read in this tab. Only this tab holds the ML-KEM key the committee sealed to.
export async function openReads(s, view, update) {
  s.opened ??= {};
  for (const read of view.reads) {
    if (s.opened[read.hash]) continue;
    const receipt = await pub.getTransactionReceipt({ hash: read.hash });
    const result = await openSealedReceipt(view.address, read.handle, s.seal, receipt, msg => update("read", msg));
    if (result.digest !== read.digest) throw Error("Opened value differs from the finalized batch digest.");
    s.opened[read.hash] = { ...read, value: result.value, nodes: result.nodes, openedAt: new Date().toISOString() };
  }
  return view.reads.map(read => s.opened[read.hash]);
}

const word = (value, bytes) => value.toString(16).padStart(bytes * 2, "0");
// Search one transaction's calldata and logs for a plaintext, as 8-byte and 32-byte big-endian words.
export async function plaintextScan(hash, value) {
  const [tx, receipt] = await Promise.all([pub.getTransaction({ hash }), pub.getTransactionReceipt({ hash })]);
  const haystacks = [tx.input.slice(2).toLowerCase(), ...receipt.logs.map(l => (l.data.slice(2) + l.topics.map(t => t.slice(2)).join("")).toLowerCase())];
  const count = needle => haystacks.reduce((n, h) => { let i = -1, c = 0; while ((i = h.indexOf(needle, i + 1)) !== -1) if (i % 2 === 0) c++; return n + c; }, 0);
  return { hash, calldataBytes: (tx.input.length - 2) / 2, logs: receipt.logs.length, hits8: count(word(value, 8)), hits32: count(word(value, 32)) };
}

export function ChainSees({ rows, scans }) {
  return <section className="card chain-sees" aria-labelledby="chain-sees-heading">
    <h2 id="chain-sees-heading">What the chain sees</h2>
    <p className="sub">Public data on Diana for this session. Amounts appear only as ciphertext handles.</p>
    <div className="tablewrap"><table><tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table></div>
    {scans.length > 0 && <ul className="steps" aria-label="Plaintext search">{scans.map(s => <li key={s.label}><span>{s.label} · searched {s.calldataBytes.toLocaleString()} calldata bytes and {s.logs} logs for the 8- and 32-byte words · {s.hits8 + s.hits32 === 0 ? "not found" : "found " + (s.hits8 + s.hits32) + " times"}</span></li>)}</ul>}
  </section>;
}

export function Progress({ items, steps }) {
  return <ol className="demo-progress" aria-live="polite">{items.map(([key, label]) => <li key={key} data-active={!!steps[key]}><strong>{label}</strong><span>{steps[key] || "Waiting"}</span></li>)}</ol>;
}

export function Intro({ title, children, session, busy, onStart, label }) {
  return <div className="demo-intro"><div><h2 id={title.id}>{title.text}</h2>{children}<p>{provenInputLabel}</p></div>
    {!session && <button className="btn" disabled={!!busy} onClick={onStart}>{busy || label}</button>}
  </div>;
}

export const seconds = (from, to) => from && to ? ((Date.parse(to) - Date.parse(from)) / 1000).toFixed(1) + " s" : "—";
export const blocksLeft = (end, head) => head == null ? "" : end > head ? (end - head) + " blocks left (about " + Math.ceil((end - head) * blockSeconds / 60) + " min)" : "bidding closed";
export { short, fmtQor, encryptAndAttest, explorer };
