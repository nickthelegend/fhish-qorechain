import { useCallback, useEffect, useMemo, useState } from "react";
import { decodeEventLog, formatEther, parseEther } from "viem";
import {
  A, DEV_ACCOUNTS, EXPLORER, NETWORK, RELAYER, attestInput, chainIndex, challenges, claimFor, dep, encryptInBrowser,
  fmtQor, injectedWallet, pub, receipts, relayerStatus, revealInBrowser, send, short, walletFor,
} from "./lib/fhish.js";

const TABS = ["Overview", "Pay", "Mandate", "Score", "Verify"];

// ------------------------------------------------------------------ small pieces

function Cipher({ h }) {
  return <span className="cipher" title={h}>{short(h, 8)}</span>;
}

function Tx({ hash }) {
  if (!hash) return null;
  return EXPLORER ? <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer" className="mono">{short(hash)}</a> : <span className="mono" title={hash}>{short(hash)}</span>;
}

function Steps({ steps }) {
  if (!steps.length) return null;
  return (
    <ul className="steps">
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
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);
  const refresh = useCallback(async () => {
    try {
      const [i, h] = await Promise.all([chainIndex(), relayerStatus()]);
      setIndex(i);
      setHealth(h);
      setError(null);
    } catch (e) {
      setError(e.shortMessage ?? e.message);
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, ms);
    return () => clearInterval(t);
  }, [refresh, ms]);
  return { index, health, error, refresh };
}

// ------------------------------------------------------------------ Overview

function Overview({ index, health, rc, ch }) {
  const final = index ? index.batches.filter((b) => b.final).length : 0;
  const pending = index ? index.batches.filter((b) => b.status === "Pending" && !b.final).length : 0;
  const invalid = index ? index.batches.filter((b) => b.status === "Invalid").length : 0;
  const settledOps = index ? index.batches.filter((b) => b.final).reduce((n, b) => n + b.leaves.length, 0) : 0;
  return (
    <>
      <div className="hero">
        <h1>Contracts that compute on data <em>nobody can read</em>. Post-quantum, end to end.</h1>
        <p>Inputs are TFHE ciphertexts (LWE lattices), encrypted in your browser. Results come back in ML-DSA-87 signed batches that QoreChain checks with its pqcVerify precompile. Your answers are sealed to your ML-KEM-1024 key. No single machine ever holds the decryption key.</p>
      </div>
      <div className="grid g5">
        <div className="card kpi"><div className="n">{index ? index.ops.length : "—"}</div><div className="l">FHE operations recorded</div></div>
        <div className="card kpi"><div className="n">{index ? settledOps : "—"}</div><div className="l">results final on chain</div></div>
        <div className="card kpi"><div className="n">{index ? `${final}/${pending}` : "—"}</div><div className="l">batches final / in window</div></div>
        <div className="card kpi"><div className="n">{ch ? ch.filter((c) => c.fraud).length : "—"}</div><div className="l">fraud proofs won{invalid ? ` · ${invalid} batches undone` : ""}</div></div>
        <div className="card kpi"><div className="n">{rc ? rc.length : "—"}</div><div className="l">2-of-3 decryption receipts</div></div>
      </div>

      <div className="section card">
        <h2>How one value moves</h2>
        <p className="sub">Every step below is live in this deployment; nothing is simulated.</p>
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
              {index && !index.ops.length && <tr><td colSpan={5} className="empty">No encrypted operations yet. Wrap some QOR in Pay to start.</td></tr>}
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

function Reveal({ wallet, handle, unit = "QOR", scale = fmtQor }) {
  const a = useAction();
  const [value, setValue] = useState(null);
  useEffect(() => setValue(null), [handle]);
  if (!handle || /^0x0+$/.test(handle)) return <div className="note">Nothing encrypted here yet.</div>;
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Cipher h={handle} />
        <button className="btn amber" disabled={a.busy} onClick={() => a.run(async (step) => {
          const r = await revealInBrowser(wallet, handle, step);
          setValue(r.value);
          step(`decrypted by you, with nodes ${r.nodes.join(" and ")}`);
        })}>{a.busy ? "Revealing…" : "Reveal to me"}</button>
      </div>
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
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);
  const units = (s) => BigInt(Math.round(Number(s) * 1e6));
  return (
    <div className="grid g2">
      <div className="card">
        <h2>Your cQOR balance</h2>
        <p className="sub">A ciphertext handle. Only you (and the token contract) may read it.</p>
        <Reveal wallet={wallet} handle={bal} />
      </div>
      <div className="card">
        <h2>Wrap QOR</h2>
        <p className="sub">Native QOR in, an encrypted balance out (6 decimals, like uqor).</p>
        <div className="row">
          <input value={wrapAmt} onChange={(e) => setWrapAmt(e.target.value)} inputMode="decimal" aria-label="QOR to wrap" />
          <button className="btn" disabled={wrapA.busy} onClick={() => wrapA.run(async (step) => {
            step(`wrap ${wrapAmt} QOR`);
            const rc = await send(wallet, dep.token, A.ConfidentialQOR, "wrap", [], parseEther(wrapAmt));
            step(`included in block ${rc.blockNumber} · ${rc.gasUsed} gas · ${rc.transactionHash.slice(0, 12)}…`);
            load();
          })}>Wrap</button>
        </div>
        <Steps steps={wrapA.steps} />
      </div>
      <div className="card">
        <h2>Send privately</h2>
        <p className="sub">The amount is encrypted in this tab. If it exceeds your balance, nothing moves and nobody learns that.</p>
        <div className="field"><label>To</label>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {accounts.filter((x) => x.account.address !== me).map((x) => <option key={x.name} value={x.account.address}>{x.name} · {short(x.account.address)}</option>)}
          </select>
        </div>
        <div className="row">
          <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" aria-label="QOR to send" />
          <button className="btn" disabled={sendA.busy} onClick={() => sendA.run(async (step) => {
            step("encrypt the amount here (tfhe 1.8.2 WASM, network public key)");
            const enc = await encryptInBrowser(5, units(amt));
            step(`ciphertext ${enc.bytes.toLocaleString()} bytes in ${enc.ms} ms; the relayer attests it with ML-DSA-87`);
            const inp = await attestInput({ ty: 5, list: enc.hex, user: me, app: dep.token });
            step("the token checks that attestation with pqcVerify and computes select(amount ≤ balance, amount, 0)");
            const rc = await send(wallet, dep.token, A.ConfidentialQOR, "confidentialTransfer", [to, inp.handle, inp.proof]);
            step(`sent · block ${rc.blockNumber} · ${rc.gasUsed} gas`);
            load();
          })}>Encrypt & send</button>
        </div>
        <Steps steps={sendA.steps} />
      </div>
      <div className="card">
        <h2>Unwrap</h2>
        <p className="sub">Paid only against a receipt: 2 of 3 nodes sign the decrypted amount, and the ciphertext must be final in settlement.</p>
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
                step(`your QOR balance changed by ${formatEther(after - before)} (after gas)`);
                load();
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
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);
  if (!ow || !ag) return <div className="setup">Mandate needs the owner and agent accounts of this deployment.</div>;
  const units = (s) => BigInt(Math.round(Number(s) * 1e6));
  return (
    <div className="grid g2">
      <div className="card">
        <h2>Owner · {owner.name}</h2>
        <p className="sub">Sets the agent's budget as a ciphertext only the owner may decrypt.</p>
        <div className="row">
          <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" aria-label="limit in QOR" />
          <button className="btn" disabled={setA.busy} onClick={() => setA.run(async (step) => {
            step("fund the mandate with 2 QOR of cQOR");
            await send(ow, dep.mandate, A.SpendMandate, "fund", [], parseEther("2"));
            step("encrypt the limit here and get it attested");
            const enc = await encryptInBrowser(5, units(limit));
            const inp = await attestInput({ ty: 5, list: enc.hex, user: owner.account.address, app: dep.mandate });
            const rc = await send(ow, dep.mandate, A.SpendMandate, "setLimit", [inp.handle, inp.proof]);
            step(`limit set · block ${rc.blockNumber}`);
            load();
          })}>Fund & set limit</button>
        </div>
        <Steps steps={setA.steps} />
        <div style={{ marginTop: 16 }}><Reveal wallet={ow} handle={remaining} /></div>
      </div>
      <div className="card">
        <h2>Agent</h2>
        <p className="sub">Pays from the budget. It cannot read the limit, and an over-limit payment silently moves nothing, so probing teaches it nothing.</p>
        <div className="row">
          <input value={pay} onChange={(e) => setPay(e.target.value)} inputMode="decimal" aria-label="payment in QOR" />
          <button className="btn" disabled={payA.busy} onClick={() => payA.run(async (step) => {
            step(`encrypt ${pay} QOR here (the agent's own input)`);
            const enc = await encryptInBrowser(5, units(pay));
            const inp = await attestInput({ ty: 5, list: enc.hex, user: agent.account.address, app: dep.mandate });
            const rc = await send(ag, dep.mandate, A.SpendMandate, "pay", [shop.account.address, inp.handle, inp.proof]);
            step(`paid ${shop.name} whatever the limit allows · block ${rc.blockNumber} · the agent's call always succeeds`);
            load();
          })}>Pay {shop?.name}</button>
          <button className="btn ghost" disabled={probe.busy} onClick={() => probe.run(async (step) => {
            step("the agent asks to decrypt its own limit…");
            try {
              await pub.simulateContract({ account: agent.account, address: dep.oracle, abi: A.FhishDecryptionOracle, functionName: "requestUserDecryption", args: [remaining] });
            } catch (e) {
              throw new Error(`refused on chain: ${e.cause?.data?.errorName ?? e.shortMessage}`);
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
  const model = dep.scoreModel ?? { weights: ["3", "2", "5"], bias: "100", threshold: "700" };
  const names = ["Income band", "Years repaid on time", "Savings band"];
  const [xs, setXs] = useState([120, 90, 40]);
  const [mine, setMine] = useState(null);
  const [decisions, setDecisions] = useState([]);
  const a = useAction();
  const load = useCallback(async () => {
    const id = await pub.readContract({ address: dep.score, abi: A.EncryptedScore, functionName: "latest", args: [me] });
    const app = await pub.readContract({ address: dep.score, abi: A.EncryptedScore, functionName: "applications", args: [id] });
    setMine(app[0].toLowerCase() === me.toLowerCase() ? { id, score: app[1], decided: app[3], approved: app[4] } : null);
    const ev = A.EncryptedScore.find((x) => x.type === "event" && x.name === "Decided");
    const logs = await pub.getLogs({ address: dep.score, event: ev, fromBlock: BigInt(dep.deployedAt), toBlock: await pub.getBlockNumber(), strict: true });
    setDecisions(logs.map((l) => ({ ...l.args, tx: l.transactionHash })).reverse());
  }, [me]);
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);
  return (
    <div className="grid g2">
      <div className="card">
        <h2>Apply</h2>
        <p className="sub">Public model: score = {model.bias} + {model.weights.map((w, i) => `${w}·x${i + 1}`).join(" + ")}; approved if score ≥ {model.threshold}. Your features are encrypted here.</p>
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
            const enc = await encryptInBrowser(5, BigInt(x));
            ins.push(await attestInput({ ty: 5, list: enc.hex, user: me, app: dep.score }));
          }
          step("the contract runs mulScalar and add on the ciphertexts, then score ≥ threshold");
          const rc = await send(wallet, dep.score, A.EncryptedScore, "submit", [ins.map((x) => x.handle), ins.map((x) => x.proof)]);
          step(`submitted · ${rc.gasUsed} gas · the decision settles after the challenge window`);
          load();
        })}>Encrypt & apply</button>
        <Steps steps={a.steps} />
        {mine && (
          <div style={{ marginTop: 18 }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <span className="note">Decision</span>
              {mine.decided ? <span className={`tag ${mine.approved ? "ok" : "no"}`}>{mine.approved ? "approved" : "declined"}</span> : <span className="tag pending">settling…</span>}
            </div>
            <Reveal wallet={wallet} handle={mine.score} unit="points" scale={(v) => v.toString()} />
          </div>
        )}
      </div>
      <div className="card">
        <h2>What the lender sees</h2>
        <p className="sub">Only the decision, threshold-decrypted by 2 of 3 nodes. Never the score, never a feature.</p>
        <div className="tablewrap">
          <table style={{ minWidth: 380 }}>
            <thead><tr><th>Applicant</th><th>Decision</th><th>Request</th></tr></thead>
            <tbody>
              {!decisions.length && <tr><td colSpan={3} className="empty">No decisions yet.</td></tr>}
              {decisions.map((d) => (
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

function Verify({ index, rc, ch }) {
  const [h, setH] = useState("");
  const a = useAction();
  return (
    <>
      <div className="card section">
        <h2>Check any result yourself</h2>
        <p className="sub">Paste a ciphertext handle: we find the op that made it, the digest the coprocessor posted, its Merkle proof, and ask the settlement contract whether it is final.</p>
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
      <div className="section">
        <h3>Batches (ML-DSA-87 signed, verified by pqcVerify)</h3>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Batch</th><th>Ops</th><th>Results root</th><th>Status</th><th>Tx</th></tr></thead>
            <tbody>
              {!index?.batches.length && <tr><td colSpan={5} className="empty">No batches yet.</td></tr>}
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
            <table style={{ minWidth: 360 }}>
              <thead><tr><th>#</th><th>Batch · op</th><th>Ruling</th></tr></thead>
              <tbody>
                {!ch?.length && <tr><td colSpan={3} className="empty">No challenges.</td></tr>}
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
            <table style={{ minWidth: 360 }}>
              <thead><tr><th>Request</th><th>Value</th><th>Signers</th></tr></thead>
              <tbody>
                {!rc?.length && <tr><td colSpan={3} className="empty">No public decryptions yet.</td></tr>}
                {rc?.map((r) => (
                  <tr key={r.id.toString()}><td className="mono">#{r.id.toString()}</td><td><span className="tag amber">{r.plaintext.toString()}</span></td><td className="mono">{[0, 1, 2].filter((j) => (r.signers >> BigInt(j)) & 1n).map((j) => `node ${j}`).join(" + ")}</td></tr>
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

export default function App() {
  const [tab, setTab] = useState(() => {
    try {
      return localStorage.getItem("fhish.tab") ?? "Overview";
    } catch {
      return "Overview";
    }
  });
  const { index, health, error } = useIndex();
  const [rc, setRc] = useState(null);
  const [ch, setCh] = useState(null);
  const [who, setWho] = useState(DEV_ACCOUNTS[0]?.name ?? null);
  const [injected, setInjected] = useState(null);
  useEffect(() => {
    try {
      localStorage.setItem("fhish.tab", tab);
    } catch {}
  }, [tab]);
  useEffect(() => {
    const load = () => Promise.all([receipts(), challenges()]).then(([r, c]) => { setRc(r); setCh(c); }).catch(() => {});
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);
  const wallet = useMemo(() => {
    if (injected) return injected;
    const a = DEV_ACCOUNTS.find((x) => x.name === who);
    return a ? walletFor(a.account) : null;
  }, [who, injected]);

  if (!dep) {
    return <div className="wrap"><div className="setup" style={{ marginTop: 40 }}><b>Setup required.</b> No deployment found for network “{NETWORK}”. Run <code>scripts/docker-up.sh</code> (or <code>node packages/node/src/deploy.mjs --network {NETWORK}</code>), then <code>pnpm --filter @fhish/dashboard build</code>.</div></div>;
  }
  const online = health?.coprocessor && health.nodes.filter(Boolean).length >= 2;
  return (
    <div className="wrap">
      <header className="top">
        <div className="brand"><img src="/fhish.svg" alt="" /><div><b>Fhish</b><br /><span>on QoreChain</span></div></div>
        <span className="pill"><span className={`dot ${!health ? "" : online ? "on" : "off"}`} />{!health ? "checking relayer…" : online ? `relayer up · ${health.nodes.filter(Boolean).length}/3 nodes` : "relayer offline"}</span>
        <span className="pill">{NETWORK === "local" ? "devchain 98000" : "qorechain-diana"}{index ? ` · block ${index.head}` : ""}</span>
        {DEV_ACCOUNTS.length > 0 && !injected ? (
          <select value={who ?? ""} onChange={(e) => setWho(e.target.value)} aria-label="account">
            {DEV_ACCOUNTS.map((a) => <option key={a.name} value={a.name}>{a.name} · {short(a.account.address)}</option>)}
          </select>
        ) : (
          <button className="btn ghost" onClick={async () => setInjected(await injectedWallet())}>{injected ? short(injected.account.address) : "Connect wallet"}</button>
        )}
      </header>
      <nav className="tabs" role="tablist">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      {error && <div className="setup"><b>Can't read the chain.</b> {error}</div>}
      {!online && health && <div className="setup"><b>The relayer is not reachable.</b> Start it with <code>scripts/docker-up.sh</code>; nothing can be computed or revealed until it is up.</div>}
      {tab === "Overview" && <Overview index={index} health={health} rc={rc} ch={ch} />}
      {tab === "Pay" && wallet && <Pay wallet={wallet} accounts={DEV_ACCOUNTS} />}
      {tab === "Mandate" && <Mandate accounts={DEV_ACCOUNTS} />}
      {tab === "Score" && wallet && <Score wallet={wallet} />}
      {tab === "Verify" && <Verify index={index} rc={rc} ch={ch} />}
      <footer className="foot">
        <span>Fhish · MIT · built on the Fhish core (credited) and Zama's tfhe-rs</span>
        <span>ML-DSA-87 via QoreChain pqcVerify 0x…0a01 · ML-KEM-1024 via QoreSeal</span>
        {NETWORK === "local" && <span>Local accounts use the public test mnemonic; keys for seal and ML-DSA live in this browser.</span>}
      </footer>
    </div>
  );
}
