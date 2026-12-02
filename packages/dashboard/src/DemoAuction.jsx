import { useEffect, useState } from "react";
import { testnet, request, blocksLeft, ChainSees, explorer, fmtQor, Intro, openReads, plaintextScan, Progress, seconds, short, Tx, units, useAppSession } from "./DemoApps.jsx";
import { RELAYER } from "./lib/fhish.js";
import { signedInput, SigningStage, TAG, useServerSigning, useSigning } from "./SigningStage.jsx";

const steps = [["account", "Sponsored account"], ["round", "Auction round"], ["encryption", "Encryption"], ["bid", "Diana bid"], ["close", "Close & committee reveal"], ["read", "Sealed refund"]];

export default function DemoAuction() {
  const app = useAppSession("auction");
  const { view, state, busy, error, run, head } = app;
  const [amount, setAmount] = useState(""), [local, setLocal] = useState({}), [opened, setOpened] = useState(null), [scans, setScans] = useState([]);
  const update = (key, text) => setLocal(p => ({ ...p, [key]: text }));
  const sign = useSigning();
  useServerSigning(view, sign, { action: "bid", actionLabel: "sealed bid" });
  const round = view?.round, deposit = BigInt(round?.deposit ?? 10000);
  const winnerLabel = round?.winner && (round.winner.toLowerCase() === view.address?.toLowerCase() ? "You" : round.demoBidders.find(b => b.address.toLowerCase() === round.winner.toLowerCase())?.label ?? short(round.winner));
  // FhishCommittee checks each node's ML-DSA-87 signature on the reveal with pqcVerify before the oracle settles it.
  useEffect(() => {
    if (!view?.txs?.bid || !round?.reveal?.closeTx) return;
    if (!round.reveal.settledTx) sign.begin("reveal", "Committee reveals the winner", TAG.pq);
    else sign.done("reveal", "nodes " + round.reveal.signers.join(" + ") + " signed the result · checked by pqcVerify on chain", round.reveal.settledTx);
  }, [round?.reveal?.closeTx, round?.reveal?.settledTx, view?.txs?.bid]);

  async function bid() {
    const s = state.current;
    const value = units(amount, deposit, "a bid in QOR");
    s.bidValue = value;
    s.input ??= await signedInput(value, view.address, round.auction, sign, "", msg => update("encryption", msg));
    s.bidAt = new Date().toISOString();
    update("encryption", "Encrypted in this browser · " + short(s.input.ctDigest));
    app.setView(await request(s, "/auction/bid", { handle: s.input.handle, proof: s.input.proof }));
  }

  // Close-out: verify the reveal batch, open the sealed refund and search the bid transaction for the plaintext.
  useEffect(() => {
    if (!view || view.state !== "done" || opened || busy) return;
    run("Opening your sealed refund…", async () => {
      const s = state.current;
      if (round.reveal?.handle) {
        const claim = await fetch(RELAYER + "/handle/" + round.reveal.handle).then(r => r.ok ? r.json() : null).catch(() => null);
        if (claim) update("revealBatch", claim.batchId);
      }
      sign.begin("read", "Private reads inside your window", TAG.evm);
      sign.done("read", view.reads.length + " private read" + (view.reads.length > 1 ? "s" : "") + " signed by the demo service", view.reads[0]?.hash);
      const reads = await sign.track("open", "Committee shares sealed to this tab", TAG.kem, () => openReads(s, view, update));
      sign.done("open", "each node's ML-DSA-87 signature verified and its ML-KEM-1024 envelope opened here · nodes " + reads[0].nodes.join(", "));
      const refund = reads[0].value, won = view.result.won;
      const expected = won ? deposit - s.bidValue : deposit;
      if (refund !== expected) throw Error("Opened refund differs from the auction rules.");
      setOpened({ reads, won });
      update("read", "Opened in this tab with nodes " + reads[0].nodes.join(", "));
      if (s.bidValue && view.txs.bid) setScans([{ label: "Your bid " + fmtQor(s.bidValue) + " QOR in the bid transaction", ...await plaintextScan(view.txs.bid, s.bidValue) }]);
    });
  }, [view?.state]);

  const remote = view?.steps ?? {};
  const progress = {
    account: remote.account?.text, round: round && ("Round " + round.id + " · " + (round.state === "open" ? blocksLeft(round.endBlock, head) : round.state)),
    encryption: local.encryption, bid: remote.bid?.text ?? (view?.state === "input_queued" ? "Submitting your sealed bid…" : ""),
    close: round?.reveal ? (round.state === "decided" ? "Winner: " + winnerLabel + " · nodes " + round.reveal.signers.join(" + ") + " signed" : "Closed in block " + round.reveal.closeBlock + " · waiting for the committee") : round && view?.txs?.bid ? "Closes at block " + round.endBlock + " · " + blocksLeft(round.endBlock, head) : "",
    read: local.read ?? remote.read?.text ?? remote.settle?.text,
  };
  const chainRows = view?.txs?.bid ? [
    ["Bid transaction", <Tx hash={view.txs.bid}/>],
    ["Your bid", <code title={state.current?.input?.handle}>Handle {short(state.current?.input?.handle, 8)}</code>],
    ["Ciphertext digest", <code>{short(state.current?.input?.ctDigest, 10)}</code>],
    ["Deposit (public)", "0.01 QOR, the same for every bidder"],
    ...(round.demoBidders ?? []).map(b => [b.label + " (service)", <Tx hash={b.bid}>{"Sealed bid " + short(b.bid, 6)}</Tx>]),
    ...(round.reveal?.closeTx ? [["Close", <Tx hash={round.reveal.closeTx}/>]] : []),
    ...(round.reveal?.settledTx ? [["Committee reveal", <><Tx hash={round.reveal.settledTx}/> · winner index {round.reveal.winnerIndex}</>]] : []),
  ] : [];

  return <>
    <section className="demo-pay card" aria-labelledby="auction-heading">
      <Intro title={{ id: "auction-heading", text: "Bid without showing your price" }} session={view} busy={busy} label="Start auction session"
        onStart={() => run("Preparing account…", app.start)}>
        <p>Seal a bid of up to the 0.01 test QOR deposit against two demo bidders run by the Fhish service. The committee reveals only who won. Losing bids stay sealed.</p>
      </Intro>
      <div className="demo-layout"><div className="demo-main">
      {!view ? <div className="demo-empty"><strong>How the sealed auction works</strong><ol>
          <li>The demo service funds a single-use Diana account and joins you to the open round.</li>
          <li>Your bid is encrypted and proven here. Two service bidders bid too, also sealed.</li>
          <li>After the round closes the committee reveals only the winner, and only this tab opens your refund.</li></ol></div> : <>
        <p className="demo-account">Diana account <code title={view.address ?? ""}>{view.address ? short(view.address, 8) : "being prepared"}</code>
          {round?.auction && <> · Auction <a href={explorer + "/address/" + round.auction + testnet} target="_blank" rel="noreferrer"><code>{short(round.auction, 6)}</code></a></>} · Keep this tab open.</p>
        {round?.demoBidders?.length > 0 && <p className="sub">Competing: {round.demoBidders.map(b => b.label).join(" and ")}, sponsored by the Fhish service. Their bids were encrypted on the service and are not shown to anyone.</p>}
        <form className="demo-form" onSubmit={e => { e.preventDefault(); run("Bid in progress…", bid); }}><label htmlFor="auction-amount">Your sealed bid in QOR</label>
          <div className="row"><div className="amount-field"><input id="auction-amount" inputMode="decimal" placeholder="0.005" autoComplete="off" value={amount} disabled={!!busy || view.state !== "ready"} onChange={e => setAmount(e.target.value)}/><span aria-hidden="true">QOR</span></div>
            <button className="btn" disabled={!!busy || view.state !== "ready"}>{busy || (view.state === "ready" ? "Encrypt & bid" : view.txs?.bid ? "Bid sealed" : "Preparing account…")}</button></div></form>
        {opened && <div className="demo-result"><span className="demo-result-label">{opened.won ? "You won the lot. Deposit returned after paying your bid" : "Another bidder won. Your full deposit came back"}</span><strong>{fmtQor(opened.reads[0].value)} QOR</strong>{opened.reads[1] && <span>Lot received · {fmtQor(opened.reads[1].value)} Goods</span>}<span>Opened in this tab by committee nodes {opened.reads[0].nodes.join(", ")}</span></div>}
        <Progress items={steps} steps={progress}/>
        {view.txs && <details><summary>Transaction evidence</summary>
          <p>Account funding <Tx hash={view.txs.grant}/> · Window <Tx hash={view.txs.window}/> · Seal key <Tx hash={view.txs.bind}/></p>
          <p>Deposit wrap <Tx hash={view.txs.wrap}/> · Auction operator <Tx hash={view.txs.operator}/> · Bid <Tx hash={view.txs.bid}/></p>
          {round && <p>Round {round.id} · Deploy <Tx hash={round.txs.deploy}/> · Lot listed <Tx hash={round.txs.list}/></p>}
          {round?.reveal && <p>Close <Tx hash={round.reveal.closeTx}/> · Decryption request #{round.reveal.requestId} · Receipt <code>{short(round.reveal.receiptHash, 10)}</code>{local.revealBatch && <> · Batch {local.revealBatch}</>}</p>}
          {view.txs.settle && <p>Settle <Tx hash={view.txs.settle}/>{view.txs.lot && <> · Lot <Tx hash={view.txs.lot}/></>} · Private reads {view.reads.map(r => <Tx key={r.hash} hash={r.hash}/>)}</p>}
          <p>Timing · session {seconds(state.current?.clicked, view.steps.account?.updated)} · bid {seconds(state.current?.bidAt, view.steps.bid?.at)} · close to reveal {seconds(round?.reveal?.closedAt, round?.reveal?.decidedAt)} · reveal to refund opened {seconds(round?.reveal?.decidedAt, opened?.reads[0]?.openedAt)}</p>
        </details>}
        {view.error && <p className="setup" role="status">{view.error}</p>}
      </>}
      </div><aside className="demo-side"><SigningStage sign={sign}/></aside></div>
      {error && <p className="setup" role="alert">{error}</p>}
    </section>
    {chainRows.length > 0 && <ChainSees rows={chainRows} scans={scans}/>}
  </>;
}
