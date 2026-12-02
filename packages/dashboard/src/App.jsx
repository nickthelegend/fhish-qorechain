import { inputPolicy, receiptInputs } from "../../../deploy/web/payment/diana.mjs";
import { operatorNotice } from "./presentation/diana.js";
import DemoPay from "./DemoPay.jsx";
import DemoAuction from "./DemoAuction.jsx";
import DemoTrade from "./DemoTrade.jsx";
import Examples from "./Examples.jsx";
import Fingerprint from "./Fingerprint.jsx";
import QorexConnect from "./lib/QorexConnect.jsx";
import Brand from "./presentation/Brand.jsx";
import NativeRegistryLinks from "./presentation/NativeRegistryLinks.jsx";
import { createContext, useContext, useCallback, useEffect, useMemo, useState } from "react";
import { decodeEventLog, formatEther, parseEther } from "viem";
import {
  A, DEV_ACCOUNTS, EXPLORER, NETWORK, RELAYER, logs, chainIndex, challenges, claimFor, dep, encryptAndAttest,
  fmtQor, injectedWallet, pub, receipts, relayerStatus, revealInBrowser, send, short, walletFor,
} from "./lib/fhish.js";

import { tabs as TABS } from "./cosmos/routes.jsx";

// ------------------------------------------------------------------ small pieces

function Cipher({ h }) {
  return <span className="cipher" title={h}>{short(h, 8)}</span>;
}

function Tx({ hash }) {
  if (!hash) return null;
  return EXPLORER ? <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer" className="mono">{short(hash)}</a> : <span className="mono" title={hash}>{short(hash)}</span>;
}

function Empty({ art, children }) {
  return <div className="empty-illustration"><img alt="" src={`/art/${art}.webp`}/><p>{children}</p></div>;
}

function Steps({ steps }) {
  if (!steps.length) return null;
  return (
    <ul className="steps" aria-live="polite">
      {steps.map((s, i) => <li key={i} className={s.state}><span>{s.text}</span></li>)}
    </ul>
  );
}

/** Run an action, logging each step; the last step turns into done/fail. */
function useAction() {
  const [steps, setSteps] = useState([]);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn) => {
    setBusy(true);
    setSteps([]);
    const step = (text) => setSteps((s) => [...s.map((x) => ({ ...x, state: "done" })), { text, state: "" }]);
    try {
      const out = await fn(step);
      setSteps((s) => s.map((x) => ({ ...x, state: "done" })));
      return out;
    } catch (e) {
      setSteps((s) => [...s.map((x) => ({ ...x, state: "done" })), { text: e.shortMessage ?? e.message, state: "fail" }]);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return { steps, busy, run };
}

function statusOf(index, seq) {
  const b = [...index.batches].reverse().find((x) => x.status !== "Invalid" && seq >= x.fromSeq && seq <= x.toSeq);
  if (!b) return <span className="tag pending">not settled yet</span>;
  if (b.status === "Challenged") return <span className="tag challenged">challenged</span>;
  if (b.final) return <span className="tag final">final · batch {b.id}</span>;
  return <span className="tag pending">batch {b.id} · {Math.max(0, b.finalAt - index.head)} blocks to final</span>;
}

// ------------------------------------------------------------------ data

function useIndex(ms = 3000) {
  const [index, setIndex] = useState(null);
  const [rc, setRc] = useState(null);
  const [ch, setCh] = useState(null);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!dep) return;
    let active = true, timer;
    async function read() {
      try {
        const [i, h, r, c] = await Promise.all([chainIndex(), relayerStatus(), receipts(), challenges()]);
        if (active) { setIndex(i); setHealth(h); setRc(r); setCh(c); setError(null); }
      } catch (e) {
        if (active) { setError(e.shortMessage ?? e.message); setIndex(null); setHealth(null); setRc(null); setCh(null); }
      } finally {
        if (active) timer = setTimeout(read, ms);
      }
    }
    read();
    return () => { active = false; clearTimeout(timer); };
  }, [ms]);
  return { index, health, rc, ch, error };
}

// ------------------------------------------------------------------ Overview

function Overview({ index, health, rc, ch }) {
  const final = index ? index.batches.filter((b) => b.final).length : 0;
  const pending = index ? index.batches.filter((b) => b.status === "Pending" && !b.final).length : 0;
  const invalid = index ? index.batches.filter((b) => b.status === "Invalid").length : 0;
  const settledOps = index ? index.batches.filter((b) => b.final).reduce((n, b) => n + b.leaves.length, 0) : 0;
  return (
    <>
      <div className="grid g5">
        <div className="card kpi"><div className="n">{index ? index.ops.length : "—"}</div><div className="l">FHE operations recorded</div></div>
        <div className="card kpi"><div className="n">{index ? settledOps : "—"}</div><div className="l">results final on chain</div></div>
        <div className="card kpi"><div className="n">{index ? `${final}/${pending}` : "—"}</div><div className="l">batches final / in window</div></div>
        <div className="card kpi"><div className="n">{ch ? ch.filter((c) => c.fraud).length : "—"}</div><div className="l">fraud proofs won{invalid ? ` · ${invalid} batches undone` : ""}</div></div>
        <div className="card kpi"><div className="n">{rc ? rc.length : "—"}</div><div className="l">2-of-3 decryption receipts</div></div>
      </div>

      <div className="section card">
        <h2>How one value moves</h2>
        <p className="sub">From a private input to a result its owner can open.</p>
        <div className="pipe">
          <div className="st"><div className="ic">1</div><b>Encrypt here</b><span>tfhe WASM, network key</span></div>
          <div className="st"><div className="ic">2</div><b>Attest input</b><span>ML-DSA-87, checked on chain</span></div>
          <div className="st"><div className="ic">3</div><b>Compute</b><span>contract ops → tfhe-rs relayer</span></div>
          <div className="st"><div className="ic">4</div><b>Settle</b><span>signed batch, challenge window</span></div>
          <div className="st"><div className="ic">5</div><b>Watch</b><span>anyone re-runs, fraud is slashed</span></div>
          <div className="st"><div className="ic amber">6</div><b>Reveal to you</b><span>2 of 3 nodes, ML-KEM sealed</span></div>
        </div>
      </div>

      <div className="section">
        <h3>Live operations</h3>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Seq</th><th>Op</th><th>Result</th><th>Caller</th><th>Settlement</th></tr></thead>
            <tbody>
              {!index && <tr><td colSpan={5} className="empty">Reading the chain…</td></tr>}
              {index && !index.ops.length && <tr><td colSpan={5} className="empty"><Empty art="vault">No encrypted operations yet. Wrap some QOR in Pay to start.</Empty></td></tr>}
              {index && [...index.ops].reverse().slice(0, 14).map((o) => (
                <tr key={o.seq}>
                  <td className="mono">{o.seq}</td>
                  <td className="op">{o.op}{o.op === "mulscalar" ? ` ×${BigInt(o.b)}` : ""}{o.op === "trivial" ? ` ${BigInt(o.a)}` : ""}</td>
                  <td><Cipher h={o.result} /></td>
                  <td className="mono">{label(o.caller)}</td>
                  <td>{statusOf(index, o.seq)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="section">
        <h3>Relayer</h3>
        <div className="grid g3">
          <div className="card">
            <h2>Coprocessor</h2>
            <p className="sub">tfhe-rs engine, input gateway, batch poster</p>
            {health?.coprocessor ? (
              <div className="note">{health.coprocessor.stats.evaluated} ops evaluated · {health.coprocessor.stats.inputs} inputs attested · {health.coprocessor.stats.batches} batches signed</div>
            ) : <div className="error">Not reachable at {RELAYER}</div>}
          </div>
          <div className="card">
            <h2>Decryption committee</h2>
            <p className="sub">3 nodes, any 2 decrypt; each holds 2 of 3 key shares</p>
            {(health?.nodes ?? [null, null, null]).map((n, i) => (
              <div key={i} className="note"><span className={`dot ${n ? "on" : "off"}`} /> node {i}{n ? ` · shares ${n.shares.join(", ")} · ${n.stats.decrypted} public, ${n.stats.userDecrypts} sealed` : " · offline"}</div>
            ))}
          </div>
          <div className="card">
            <h2>Contracts</h2>
            <p className="sub">{NETWORK === "local" ? "local devchain (chain 98000)" : "qorechain-diana (EVM chain 9800)"}</p>
            {["executor", "settlement", "oracle", "token", "mandate", "score"].map((k) => (
              <div key={k} className="note">{k} <span className="mono">{EXPLORER ? <a href={`${EXPLORER}/address/${dep[k]}`} target="_blank" rel="noreferrer">{short(dep[k])}</a> : short(dep[k])}</span></div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

const roles = () => Object.fromEntries(Object.entries(dep.roles ?? {}).map(([k, v]) => [v.toLowerCase(), k]));
function label(addr) {
  const r = roles()[addr.toLowerCase()];
  if (r) return r;
  const contracts = { [dep.token.toLowerCase()]: "cQOR", [dep.mandate?.toLowerCase()]: "Mandate", [dep.score?.toLowerCase()]: "Score" };
  return contracts[addr.toLowerCase()] ?? short(addr);
}

// ------------------------------------------------------------------ Pay

function units(text) {
  if (!/^\d+(?:\.\d{1,6})?$/.test(text)) throw new Error("Enter a positive QOR amount with up to six decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const result = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  if (!result || result > 2n ** 64n - 1n) throw new Error("Amount is outside the encrypted token’s range.");
  return result;
}

function useContractRead(load) {
  const [error, setError] = useState(null);
  const refresh = useCallback(async () => {
    try { await load(); setError(null); }
    catch (e) { setError(e.shortMessage ?? e.message); }
  }, [load]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [refresh]);
  return { refresh, error };
}

const IndexContext = createContext(null);

function Reveal({ wallet, handle, unit = "QOR", scale = fmtQor }) {
  const a = useAction();
  const [value, setValue] = useState(null);
  useEffect(() => setValue(null), [handle]);
  const index = useContext(IndexContext);
  const op = index?.ops.find(o => o.result === handle);
  const batch = op && index.batches.findLast(b => b.status !== "Invalid" && op.seq >= b.fromSeq && op.seq <= b.toSeq);
  if (handle == null) return <div className="note">Reading the encrypted handle…</div>;
  if (/^0x0+$/.test(handle)) return <Empty art="envelope">Nothing encrypted here yet.</Empty>;
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Cipher h={handle} />
        <button className="btn amber" disabled={a.busy || !batch?.final} onClick={() => a.run(async (step) => {
          const r = await revealInBrowser(wallet, handle, step);
          setValue(r.value);
          step(`decrypted by you, with nodes ${r.nodes.join(" and ")}`);
        })}>{a.busy ? "Revealing…" : "Reveal to me"}</button>
      </div>
      {!batch?.final && <p className="note">{batch ? "Waiting for batch finality." : "Waiting for a settled operation on this handle."}</p>}
      {value != null && <div style={{ marginTop: 12 }} className="lantern">{scale(value)} <small>{unit}</small></div>}
      <Steps steps={a.steps} />
    </div>
  );
}

function Pay({ wallet, accounts }) {
  const me = wallet.account.address;
  const [bal, setBal] = useState(null);
  const [wrapAmt, setWrapAmt] = useState("2");
  const [to, setTo] = useState(accounts.find((x) => x.account.address !== me)?.account.address ?? "");
  const [amt, setAmt] = useState("0.5");
  const [unAmt, setUnAmt] = useState("0.25");
  const wrapA = useAction();
  const sendA = useAction();
  const unA = useAction();
  const load = useCallback(async () => setBal(await pub.readContract({ address: dep.token, abi: A.ConfidentialQOR, functionName: "balanceOf", args: [me] })), [me]);
  const { refresh, error } = useContractRead(load);

  return (
    <div className="grid g2 pay-grid">
      {error && <p className="setup" role="alert">{error}</p>}
      <div className="card balance">
        <h2>Your encrypted balance</h2>
        <p className="sub">{accounts.find(x => x.account.address === me)?.name ?? short(me)} · Confidential QOR</p>
        {bal && !/^0x0+$/.test(bal) && <div className="balance-art"><Fingerprint root={bal} label="Visual fingerprint of your encrypted balance handle"/></div>}
        <Reveal key={bal} wallet={wallet} handle={bal} />
      </div>
      <div className="card">
        <h2>Send privately</h2><p className="sub">{inputPolicy(dep)}</p>
        <p className="sub">The amount is encrypted in this tab. If it exceeds your balance, nothing moves and nobody learns that.</p>
        <div className="field"><label htmlFor="recipient">Recipient</label>
          {accounts.length ? <select id="recipient" value={to} onChange={(e) => setTo(e.target.value)}>
            {accounts.filter((x) => x.account.address !== me).map((x) => <option key={x.name} value={x.account.address}>{x.name} · {short(x.account.address)}</option>)}
          </select> : <input id="recipient" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x… recipient address" />}
        </div>
        <div className="row">
          <label className="amount-label">Amount in QOR<input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" aria-label="QOR to send" /></label>
          <button className="btn" disabled={sendA.busy} onClick={() => sendA.run(async (step) => {
            const inp = await encryptAndAttest(units(amt), me, dep.token, step);
            if (wallet.key === "qorex") step("Review the encrypted transfer and signing window in QoreX.");
            const rc = await send(wallet, dep.token, A.ConfidentialQOR, "confidentialTransfer", [to, inp.handle, inp.proof]);
            step(`pqcVerify accepted · block ${rc.blockNumber} · ${rc.gasUsed} gas · tx ${short(rc.transactionHash)}`);
            await refresh();
          })}>Encrypt & send</button>
        </div>
        <Steps steps={sendA.steps} />
      </div>
      <div className="card">
        <h2>Wrap QOR</h2>
        <p className="sub">Deposit native QOR into your encrypted balance.</p>
        <div className="row">
          <input value={wrapAmt} onChange={(e) => setWrapAmt(e.target.value)} inputMode="decimal" aria-label="QOR to wrap" />
          <button className="btn" disabled={wrapA.busy} onClick={() => wrapA.run(async (step) => {
            units(wrapAmt);
            step(`Wrap ${wrapAmt} QOR`);
            const rc = await send(wallet, dep.token, A.ConfidentialQOR, "wrap", [], parseEther(wrapAmt));
            step(`included in block ${rc.blockNumber} · ${rc.gasUsed} gas · ${rc.transactionHash.slice(0, 12)}…`);
            await refresh();
          })}>Wrap</button>
        </div>
        <Steps steps={wrapA.steps} />
      </div>
      <div className="card">
        <h2>Unwrap</h2>
        <p className="sub">Withdraw native QOR once your batch is final and two nodes sign the amount.</p>
        <div className="row">
          <input value={unAmt} onChange={(e) => setUnAmt(e.target.value)} inputMode="decimal" aria-label="QOR to unwrap" />
          <button className="btn ghost" disabled={unA.busy} onClick={() => unA.run(async (step) => {
            const before = await pub.getBalance({ address: me });
            step(`ask to unwrap ${unAmt} QOR`);
            const rc = await send(wallet, dep.token, A.ConfidentialQOR, "unwrap", [units(unAmt)]);
            const ev = rc.logs.map((l) => { try { return decodeEventLog({ abi: A.ConfidentialQOR, ...l }); } catch { return null; } }).find((e) => e?.eventName === "UnwrapRequested");
            step(`request ${ev.args.requestId} · waiting for settlement finality and two node signatures`);
            for (let i = 0; i < 240; i++) {
              const r = await pub.readContract({ address: dep.oracle, abi: A.FhishDecryptionOracle, functionName: "receipts", args: [ev.args.requestId] });
              if (r[6] > 0n) {
                const after = await pub.getBalance({ address: me });
                step(`settled: ${fmtQor(r[1])} QOR paid · signers ${[0, 1, 2].filter((j) => (r[5] >> BigInt(j)) & 1n).join(" + ")} · receipt ${short(r[7])}`);
                const inputs = receiptInputs((await chainIndex()).ops,r[0],dep);
                if (inputs) for (const input of inputs) step(`Input #${input.seq} · ${input.inputProof}`);
                else step("Input history unavailable");
                step(`your QOR balance changed by ${formatEther(after - before)} (after gas)`);
                await refresh();
                return;
              }
              await new Promise((s) => setTimeout(s, 1500));
            }
            throw new Error("not settled after 6 minutes: is the relayer running?");
          })}>Unwrap</button>
        </div>
        <Steps steps={unA.steps} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Mandate

function Mandate({ accounts }) {
  const owner = accounts.find((x) => x.account.address.toLowerCase() === dep.roles?.alice?.toLowerCase());
  const agent = accounts.find((x) => x.account.address.toLowerCase() === dep.roles?.agent?.toLowerCase());
  const shop = accounts.find((x) => x.name === "Bob");
  const ow = useMemo(() => owner && walletFor(owner.account), [owner]);
  const ag = useMemo(() => agent && walletFor(agent.account), [agent]);
  const [remaining, setRemaining] = useState(null);
  const [limit, setLimit] = useState("1");
  const [pay, setPay] = useState("0.4");
  const setA = useAction();
  const payA = useAction();
  const probe = useAction();
  const load = useCallback(async () => setRemaining(await pub.readContract({ address: dep.mandate, abi: A.SpendMandate, functionName: "remaining" })), []);
  const { refresh, error } = useContractRead(load);
  if (!ow || !ag) return <div className="setup illustrated"><img alt="" src="/art/mandate.webp"/><b>Setup required · owner and agent keys</b><p>The mandate signs as two roles: the owner who sets the encrypted limit and the agent who pays from it. On Diana both keys stay with the operator, so this tab cannot sign for them. Run it locally with the devchain accounts, or read the contract and its Diana address in <a href="#/examples">Examples</a>.{dep?.mandate && EXPLORER && <> · <a href={`${EXPLORER}/address/${dep.mandate}?network=testnet`} target="_blank" rel="noreferrer">SpendMandate on Diana ↗</a></>}</p></div>;

  return (
    <div className="grid g2">
      {error && <p className="setup" role="alert">{error}</p>}
      <div className="card">
        <h2>Owner · {owner.name}</h2>
        <p className="sub">Fund with 2 QOR and set an encrypted spending limit. Only the owner can reveal what remains.</p>
        <div className="row">
          <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" aria-label="limit in QOR" />
          <button className="btn" disabled={setA.busy} onClick={() => setA.run(async (step) => {
            const quantity = units(limit);
            step("Fund the mandate with 2 QOR");
            await send(ow, dep.mandate, A.SpendMandate, "fund", [], parseEther("2"));
            const inp = await encryptAndAttest(quantity, owner.account.address, dep.mandate, step);
            const rc = await send(ow, dep.mandate, A.SpendMandate, "setLimit", [inp.handle, inp.proof]);
            step(`limit set · block ${rc.blockNumber}`);
            await refresh();
          })}>Fund & set limit</button>
        </div>
        <Steps steps={setA.steps} />
        <div style={{ marginTop: 16 }}><Reveal key={remaining} wallet={ow} handle={remaining} /></div>
      </div>
      <div className="card">
        <h2>Agent</h2>
        <p className="sub">Pays from the budget. It cannot read the limit, and an over-limit payment silently moves nothing, so probing teaches it nothing.</p>
        <div className="row">
          <input value={pay} onChange={(e) => setPay(e.target.value)} inputMode="decimal" aria-label="payment in QOR" />
          <button className="btn" disabled={payA.busy} onClick={() => payA.run(async (step) => {
            step(`encrypt ${pay} QOR here (the agent's own input)`);
            const inp = await encryptAndAttest(units(pay), agent.account.address, dep.mandate, step);
            const rc = await send(ag, dep.mandate, A.SpendMandate, "pay", [shop.account.address, inp.handle, inp.proof]);
            step(`paid ${shop.name} whatever the limit allows · block ${rc.blockNumber} · the agent's call always succeeds`);
            await refresh();
          })}>Pay {shop?.name}</button>
          <button className="btn ghost" disabled={probe.busy} onClick={() => probe.run(async (step) => {
            step("Checking the agent’s read permission…");
            try {
              await pub.simulateContract({ account: agent.account, address: dep.oracle, abi: A.FhishDecryptionOracle, functionName: "requestUserDecryption", args: [remaining] });
            } catch (e) {
              if (e.cause?.data?.errorName === "NotAllowed") { step("Access refused on chain · NotAllowed"); return; }
              throw e;
            }
            throw new Error("unexpected: the request was allowed");
          })}>Try to read the limit</button>
        </div>
        <Steps steps={[...payA.steps, ...probe.steps]} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Score

function Score({ wallet }) {
  const me = wallet.account.address;
  const model = dep.scoreModel;
  const names = ["Income band", "Repayment band", "Savings band"];
  const [xs, setXs] = useState([120, 90, 40]);
  const [mine, setMine] = useState(null);
  const [decisions, setDecisions] = useState(null);
  const a = useAction();
  const load = useCallback(async () => {
    const id = await pub.readContract({ address: dep.score, abi: A.EncryptedScore, functionName: "latest", args: [me] });
    const app = await pub.readContract({ address: dep.score, abi: A.EncryptedScore, functionName: "applications", args: [id] });
    setMine(app[0].toLowerCase() === me.toLowerCase() ? { id, score: app[1], decided: app[3], approved: app[4] } : null);
    const events = await logs(dep.score, A.EncryptedScore, "Decided");
    setDecisions(events.map((l) => ({ ...l.args, tx: l.transactionHash })).reverse());
  }, [me]);
  const { refresh, error } = useContractRead(load);
  return (
    <div className="grid g2">
      {error && <p className="setup" role="alert">{error}</p>}
      <div className="card">
        <h2>Apply</h2>
        {model && <p className="sub">Public model · {model.bias} + {model.weights.map((w, i) => `${w}·x${i + 1}`).join(" + ")}. Approval threshold {model.threshold}.</p>}
        {names.map((n, i) => (
          <div className="field" key={n}><label>{n} (x{i + 1})</label>
            <div className="range">
              <input type="range" min="0" max="200" value={xs[i]} onChange={(e) => setXs(xs.map((v, j) => (j === i ? Number(e.target.value) : v)))} aria-label={n} />
              <span className="mono">{xs[i]}</span>
            </div>
          </div>
        ))}
        <button className="btn" disabled={a.busy} onClick={() => a.run(async (step) => {
          const ins = [];
          for (const [i, x] of xs.entries()) {
            step(`encrypt x${i + 1} here and get it attested`);
            ins.push(await encryptAndAttest(BigInt(x), me, dep.score, step));
          }
          step("the contract runs mulScalar and add on the ciphertexts, then score ≥ threshold");
          const rc = await send(wallet, dep.score, A.EncryptedScore, "submit", [ins.map((x) => x.handle), ins.map((x) => x.proof)]);
          step(`submitted · ${rc.gasUsed} gas · the decision settles after the challenge window`);
          await refresh();
        })}>Encrypt & apply</button>
        <Steps steps={a.steps} />
        {mine && (
          <div style={{ marginTop: 18 }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <span className="note">Decision</span>
              {mine.decided ? <span className={`tag ${mine.approved ? "ok" : "no"}`}>{mine.approved ? "approved" : "declined"}</span> : <span className="tag pending">settling…</span>}
            </div>
            <Reveal key={mine.score} wallet={wallet} handle={mine.score} unit="points" scale={(v) => v.toString()} />
          </div>
        )}
      </div>
      <div className="card">
        <h2>Lender decisions</h2>
        <p className="sub">Only the decision, threshold-decrypted by 2 of 3 nodes. Never the score, never a feature.</p>
        <div className="tablewrap">
          <table >
            <thead><tr><th>Applicant</th><th>Decision</th><th>Request</th></tr></thead>
            <tbody>
              {!decisions?.length && <tr><td colSpan={3} className="empty">{decisions ? <Empty art="keyhole">No decisions yet.</Empty> : "Reading decisions…"}</td></tr>}
              {decisions?.map((d) => (
                <tr key={d.requestId}><td className="mono">{label(d.applicant)}</td><td><span className={`tag ${d.approved ? "ok" : "no"}`}>{d.approved ? "approved" : "declined"}</span></td><td className="mono">#{d.requestId.toString()}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Verify

function ReceiptInputs({index,handle}) {
  const inputs = index && receiptInputs(index.ops,handle,dep);
  if (!inputs) return <p>Input history unavailable.</p>;
  if (!inputs.length) return <p>Public constants only.</p>;
  return <div>Gateway policy at input inclusion<ul>{inputs.map(input =>
    <li key={input.seq}>#{input.seq} · <code title={input.handle}>{short(input.handle)}</code> · {input.inputProof}</li>)}</ul></div>;
}

function Verify({ index, rc, ch }) {
  const [h, setH] = useState("");
  const a = useAction();
  return (
    <>
      <div className="card section">
        <h2>Verify a result</h2>
        <p className="sub">Paste a ciphertext handle: we find the op that made it, the digest the coprocessor posted, its Merkle proof, and ask the settlement contract whether it is final.</p>
        <div className="field"><label htmlFor="batch-result">Choose a posted result</label>
          <select id="batch-result" value={h} onChange={(e) => setH(e.target.value)}>
            <option value="">Select batch and operation</option>
            {[...(index?.batches ?? [])].reverse().filter(b => b.status !== "Invalid").map(b => <optgroup key={b.id} label={`Batch #${b.id} · ${b.final ? "final" : b.status}`}>
              {b.leaves.map(l => <option key={l.seq} value={l.result}>Batch #{b.id} · Op {l.seq} · {short(l.result)}</option>)}
            </optgroup>)}
          </select>
        </div>
        <div className="row">
          <input value={h} onChange={(e) => setH(e.target.value.trim())} placeholder="0x… handle" aria-label="handle" />
          <button className="btn" disabled={a.busy || !/^0x[0-9a-fA-F]{64}$/.test(h)} onClick={() => a.run(async (step) => {
            const c = claimFor(await chainIndex(), h.toLowerCase());
            if (!c) throw new Error("no operation produced that handle");
            step(`made by op ${c.op.seq} (${c.op.op}) in block ${c.op.block}`);
            if (!c.batch) throw new Error("not in a batch yet");
            step(`posted digest ${short(c.digest, 10)} in batch ${c.batch.id}; Merkle proof ${c.proofOk ? "matches" : "does NOT match"} the on-chain root`);
            const ok = await pub.readContract({ address: dep.settlement, abi: A.FhishSettlement, functionName: "verifyResult", args: [BigInt(c.batch.id), BigInt(c.op.seq), h, c.digest, c.proof] });
            step(ok ? "settlement.verifyResult → true: final and unchallenged" : "settlement.verifyResult → false: still inside the challenge window, or challenged");
          })}>Verify</button>
        </div>
        <Steps steps={a.steps} />
      </div>
      {NETWORK === "diana" && <section className="section">
        <h3>Committee encryption keys</h3>
        <NativeRegistryLinks/>
      </section>}
      <div className="section">
        <h3>Batches (ML-DSA-87 signed, verified by pqcVerify)</h3>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Batch</th><th>Ops</th><th>Results root</th><th>Status</th><th>Tx</th></tr></thead>
            <tbody>
              {!index?.batches.length && <tr><td colSpan={5} className="empty"><Empty art="wafers">No batches yet.</Empty></td></tr>}
              {index && [...index.batches].reverse().map((b) => (
                <tr key={b.id}>
                  <td className="mono">#{b.id}</td>
                  <td className="mono">{b.fromSeq}–{b.toSeq}</td>
                  <td><Cipher h={b.root} /></td>
                  <td>{b.status === "Invalid" ? <span className="tag invalid">undone by a fraud proof</span> : b.status === "Challenged" ? <span className="tag challenged">challenged</span> : b.final ? <span className="tag final">final</span> : <span className="tag pending">{Math.max(0, b.finalAt - index.head)} blocks left</span>}</td>
                  <td><Tx hash={b.tx} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="grid g2 section">
        <div>
          <h3 style={{ fontFamily: "var(--display)", fontWeight: 500, fontSize: 14, color: "var(--tide)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Challenges</h3>
          <div className="tablewrap">
            <table >
              <thead><tr><th>#</th><th>Batch · op</th><th>Ruling</th></tr></thead>
              <tbody>
                {!ch?.length && <tr><td colSpan={3} className="empty"><Empty art="tower">No challenges.</Empty></td></tr>}
                {ch?.map((c) => (
                  <tr key={c.id}><td className="mono">{c.id}</td><td className="mono">{c.batchId} · {c.seq}</td><td>{!c.resolved ? <span className="tag pending">committee re-running</span> : c.fraud ? <span className="tag no">fraud: bond slashed</span> : <span className="tag ok">rejected</span>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 style={{ fontFamily: "var(--display)", fontWeight: 500, fontSize: 14, color: "var(--tide)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Decryption receipts</h3>
          <div className="tablewrap">
            <table >
              <thead><tr><th>Request</th><th>Value</th><th>Signers</th><th>Proof</th></tr></thead>
              <tbody>
                {!rc?.length && <tr><td colSpan={3} className="empty"><Empty art="stamp">No public decryptions yet.</Empty></td></tr>}
                {rc?.map((r) => (
                  <tr key={r.id.toString()}><td className="mono">#{r.id.toString()}</td><td><span className="tag amber">{r.plaintext.toString()}</span></td><td className="mono">{[0, 1, 2].filter((j) => (r.signers >> BigInt(j)) & 1n).map((j) => `node ${j}`).join(" + ")}</td><td><details className="receipt"><summary>Receipt</summary><div>Batch #{r.batchId.toString()}</div><div>Digest <code>{r.ctDigest}</code></div><div>Receipt <code>{r.receiptHash}</code></div><ReceiptInputs index={index} handle={r.handle}/></details></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ shell

const views = {
  Overview: ["Protocol overview", "Operations, contracts and the services that evaluate them.", "executor"],
  Pay: ["Private payments", "Move QOR while the amount stays encrypted.", "token"],
  Auction: ["Sealed-bid auction", "Bid while the amount stays encrypted. Only the winner is revealed.", null],
  Trade: ["Private trading", "Trade with encrypted price and size. Only the parties open the result.", "ConfidentialOTCLive"],
  Mandate: ["Spending mandate", "Give an agent a budget only its owner can read.", "mandate"],
  Score: ["Encrypted scoring", "Let the lender learn a decision while your features stay private.", "score"],
  Examples: ["Example contracts", "Every example app in the Solidity package, with its source and Diana address.", null],
  Verify: ["Watchtower & batches", "Inspect signed batches, verify a result and follow a challenge to its ruling.", "settlement"],
};

export default function App({ tab }) {
  const networkName = NETWORK === "local" ? "Local devchain" : "Diana testnet";
  const data = useIndex();
  const { index, rc, ch, health, error } = data;
  const [who, setWho] = useState(DEV_ACCOUNTS[0]?.name);
  const [injected, setInjected] = useState(null);
  const [qorexWallet, setQorexWallet] = useState(null);
  const selectQorex = useCallback((next) => {
    if (next) setInjected(null);
    setQorexWallet(next);
  }, []);
  const connect = useAction();
  const mine = useAction();
  const wallet = useMemo(() => {
    const local = DEV_ACCOUNTS.find(x => x.name === who);
    return qorexWallet ?? injected ?? (local && walletFor(local.account));
  }, [qorexWallet, injected, who]);
  const [title, description, contract] = views[tab];
  const online = health?.coprocessor && health.nodes.filter(Boolean).length >= 2;
  const pending = index?.batches.filter(b => b.status === "Pending" && !b.final) ?? [];
  const needsWallet = tab === "Score" || tab === "Pay";
  // Nine tabs scroll sideways on a phone. Keep the open one in view.
  useEffect(() => { document.querySelector(".tabs [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [tab]);
  return <div className="console">
    <header className="mast wrap"><Brand context="on QoreChain" /><div className="network"><i className={'dot '+(online ? 'on' : '')}/>{networkName}{index && ` / #${index.head}`}</div>
      {DEV_ACCOUNTS.length ? <label className="account">Account <select aria-label="Account" value={who} onChange={e=>setWho(e.target.value)}>{DEV_ACCOUNTS.map(a=><option key={a.name}>{a.name}</option>)}</select></label> :
        <button className="btn ghost" onClick={()=>connect.run(async()=>{ const next = await injectedWallet(); setQorexWallet(null); setInjected(next); })}>{injected ? short(injected.account.address) : "Connect wallet"}</button>}
    </header>
    <div className="tab-bar"><nav className="tabs wrap" aria-label="Application views">{TABS.map(t=><a key={t} aria-current={t === tab ? "page" : undefined} href={`#/${t.toLowerCase()}`}>{t}</a>)}</nav></div>
    <main className="wrap workspace">
      <header className="view-title"><div><h1>{title.substring(0, title.lastIndexOf(" ") + 1)}<em>{title.split(" ").at(-1)}</em></h1><p>{description}</p></div>{dep && contract && <div className="contract-id"><span>{contract === "ConfidentialOTCLive" ? "OTC" : contract} contract</span><code title={dep[contract] ?? dep.useCases?.[contract]}>{short(dep[contract] ?? dep.useCases?.[contract],8)}</code></div>}</header>
      {tab === "Pay" && NETWORK === "diana" && dep && !wallet && <DemoPay/>}
      {tab === "Auction" && NETWORK === "diana" && dep && <DemoAuction/>}
      {tab === "Trade" && NETWORK === "diana" && dep && <DemoTrade/>}
      {(tab === "Auction" || tab === "Trade") && NETWORK !== "diana" && <div className="setup">Setup required · The sponsored {tab === "Auction" ? "auction" : "trading"} demo runs on QoreChain Diana. Open the Diana build to try it.</div>}
      {tab === "Examples" && <Examples/>}
      {tab !== "Auction" && tab !== "Trade" && tab !== "Examples" && <QorexConnect selected={Boolean(qorexWallet)} onSelect={selectQorex}/>}
      <Steps steps={connect.steps}/>
      {tab === "Examples" ? null : !dep || error ? <div className="setup illustrated" role="alert"><img alt="" src="/art/tower.webp"/><b>Setup required</b><p>{!dep ? "No deployment was bundled for this network." : "The dashboard cannot read this deployment."} Follow the <a href="/docs/relayer/">self-hosting guide</a> to start the stack and connect the dashboard.</p>{error && <details><summary>Connection details</summary>{error}</details>}</div> :
        !index ? <div className="setup" role="status">Reading the chain and relayer…</div> : <IndexContext.Provider value={index}>
          {!online && <div className="setup">Setup required · Check the coprocessor and decryption nodes. Two reachable nodes are needed to reveal a value.</div>}
          {needsWallet && !wallet && !(tab === "Pay" && NETWORK === "diana") && <div className="setup illustrated"><img alt="" src={`/art/${tab === "Score" ? "score" : "coin"}.webp`}/><b>Connect a wallet to open {tab}</b><p>{tab === "Score" ? "Your features are encrypted in this tab and signed by your own account, so Score needs a Diana wallet. Select Connect QoreX above, approve the Diana account and submit. Read the model contract in " : "Pay with your own balance needs a Diana wallet. "}<a href="#/examples">Examples</a>.</p></div>}
          {tab === "Overview" && <Overview {...data}/>}
          {tab === "Pay" && wallet && <Pay key={wallet.account.address} wallet={wallet} accounts={DEV_ACCOUNTS}/>}
          {tab === "Mandate" && <Mandate accounts={DEV_ACCOUNTS}/>}
          {tab === "Score" && wallet && <Score key={wallet.account.address} wallet={wallet}/>}
          {tab === "Verify" && <Verify index={index} rc={rc} ch={ch}/>}
          {NETWORK === "local" && pending.length > 0 && <aside className="mine"><span>Local finality · the devchain mines on demand.</span><button className="btn ghost" disabled={mine.busy} onClick={()=>mine.run(async step=>{
            const current = await chainIndex();
            const end = Math.max(current.head, ...current.batches.filter(b => b.status === "Pending").map(b => b.finalAt));
            const blocks = end - current.head;
            if (blocks > 0) await pub.request({ method: "qore_devMine", params: [`0x${blocks.toString(16)}`] });
            step(blocks ? `Mined ${blocks} local blocks` : "All posted windows have elapsed");
          })}>Advance challenge window</button><Steps steps={mine.steps}/></aside>}
        </IndexContext.Provider>}
    </main><footer className="foot wrap"><span>Fhish on QoreChain</span><span>{NETWORK === "local" ? "Local demo accounts · Browser-held seal keys" : operatorNotice}</span><a href="/docs/">Developer docs ↗</a><a href="#/">Protocol home ↗</a></footer>
  </div>;
}
