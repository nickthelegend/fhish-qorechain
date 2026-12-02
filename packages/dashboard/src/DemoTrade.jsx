import { useEffect, useState } from "react";
import { signedInput, SigningStage, TAG, useServerSigning, useSigning } from "./SigningStage.jsx";
import { testnet, request, ChainSees, explorer, fmtQor, Intro, openReads, plaintextScan, Progress, seconds, short, Tx, units, useAppSession } from "./DemoApps.jsx";

const steps = [["account", "Sponsored account"], ["encryption", "Encryption"], ["offer", "Encrypted order"], ["accept", "Demo taker acceptance"], ["fill", "Settlement"], ["read", "Sealed results"]];
const wrapped = 10000n;

export default function DemoTrade() {
  const app = useAppSession("trade");
  const { view, state, busy, error, run } = app;
  const [size, setSize] = useState(""), [price, setPrice] = useState(""), [local, setLocal] = useState({}), [opened, setOpened] = useState(null), [scans, setScans] = useState([]);
  const update = (key, text) => setLocal(p => ({ ...p, [key]: text }));
  const sign = useSigning();
  useServerSigning(view, sign, { action: "offer", actionLabel: "encrypted order" });
  const trade = view?.trade, cap = BigInt(trade?.takerCap ?? 25000000);

  async function offer() {
    const s = state.current;
    s.size = units(size, wrapped, "a size in QOR");
    s.price = units(price, 1000000000n, "a price in Cash");
    s.sell ??= await signedInput(s.size, view.address, trade.otc, sign, "Size", msg => update("encryption", "Size · " + msg));
    s.ask ??= await signedInput(s.price, view.address, trade.otc, sign, "Price", msg => update("encryption", "Price · " + msg));
    s.offerAt = new Date().toISOString();
    update("encryption", "Size and price encrypted in this browser · " + short(s.sell.ctDigest) + " · " + short(s.ask.ctDigest));
    app.setView(await request(s, "/trade/offer", { sell: { handle: s.sell.handle, proof: s.sell.proof }, ask: { handle: s.ask.handle, proof: s.ask.proof } }));
  }

  useEffect(() => {
    if (!view || view.state !== "done" || opened || busy) return;
    run("Opening your sealed results…", async () => {
      const s = state.current;
      sign.begin("read", "Private reads inside your window", TAG.evm);
      sign.done("read", view.reads.length + " private reads signed by the demo service", view.reads[0]?.hash);
      const reads = await sign.track("open", "Committee shares sealed to this tab", TAG.kem, () => openReads(s, view, update));
      sign.done("open", "each node's ML-DSA-87 signature verified and its ML-KEM-1024 envelope opened here · nodes " + reads[0].nodes.join(", "));
      const [cash, native] = reads.map(r => r.value);
      const filled = s.price <= cap;
      if (cash !== (filled ? s.price : 0n) || native !== wrapped - s.size) throw Error("Opened balances differ from the order terms.");
      setOpened({ reads, filled });
      update("read", "Opened in this tab with nodes " + reads[0].nodes.join(", "));
      setScans([
        { label: "Size " + fmtQor(s.size) + " QOR in the order transaction", ...await plaintextScan(view.txs.offer, s.size) },
        { label: "Price " + fmtQor(s.price) + " Cash in the order transaction", ...await plaintextScan(view.txs.offer, s.price) },
        { label: "Price " + fmtQor(s.price) + " Cash in the fill transaction", ...await plaintextScan(view.txs.fill, s.price) },
        { label: "Size " + fmtQor(s.size) + " QOR in the fill transaction", ...await plaintextScan(view.txs.fill, s.size) },
      ]);
    });
  }, [view?.state]);

  const remote = view?.steps ?? {}, order = trade?.order;
  const progress = {
    account: remote.account?.text, encryption: local.encryption,
    offer: remote.offer?.text ?? (view?.state === "input_queued" ? "Submitting your encrypted order…" : ""),
    accept: remote.accept?.text, fill: remote.fill?.text, read: local.read ?? remote.read?.text,
  };
  const chainRows = view?.txs?.offer ? [
    ["Order transaction", <Tx hash={view.txs.offer}/>],
    ["Order", "#" + order.id + " · maker " + short(view.address) + " · taker " + short(trade.taker.address)],
    ["Size", <code title={order.sellHandle}>Handle {short(order.sellHandle, 8)}</code>],
    ["Price", <code title={order.askHandle}>Handle {short(order.askHandle, 8)}</code>],
    ...(view.txs.accept ? [["Taker acceptance", <Tx hash={view.txs.accept}>{"Sealed limit " + short(view.txs.accept, 6)}</Tx>]] : []),
    ...(view.txs.fill ? [["Fill", <><Tx hash={view.txs.fill}/> · fills or moves zero on ciphertexts</>]] : []),
  ] : [];

  return <>
    <section className="demo-pay card" aria-labelledby="trade-heading">
      <Intro title={{ id: "trade-heading", text: "Trade without showing price or size" }} session={view} busy={busy} label="Start trading session"
        onStart={() => run("Preparing account…", app.start)}>
        <p>Offer part of a sponsored 0.01 test QOR, wrapped as Native, to a demo taker run by the Fhish service. It has sealed a limit of {fmtQor(cap)} Cash for one order. Ask more and nothing moves.</p>
      </Intro>
      <div className="demo-layout"><div className="demo-main">
      {!view ? <div className="demo-empty"><strong>How the private trade works</strong><ol>
          <li>The demo service funds a single-use Diana account and wraps 0.01 QOR for you.</li>
          <li>Your size and price are encrypted here and offered to the demo taker.</li>
          <li>The desk fills or moves nothing on ciphertexts. Only this tab opens your results.</li></ol></div> : <>
        <p className="demo-account">Diana account <code title={view.address ?? ""}>{view.address ? short(view.address, 8) : "being prepared"}</code>
          {trade?.otc && <> · OTC desk <a href={explorer + "/address/" + trade.otc + testnet} target="_blank" rel="noreferrer"><code>{short(trade.otc, 6)}</code></a></>} · Keep this tab open.</p>
        {trade?.taker && <p className="sub">Counterparty: {trade.taker.label} <code>{short(trade.taker.address)}</code>, sponsored by the Fhish service. It can open the order terms because it is the named taker.</p>}
        <form className="demo-form" onSubmit={e => { e.preventDefault(); run("Order in progress…", offer); }}>
          <div className="row">
            <label className="amount-label" htmlFor="trade-size">Size in QOR<input id="trade-size" inputMode="decimal" placeholder="0.004" autoComplete="off" value={size} disabled={!!busy || view.state !== "ready"} onChange={e => setSize(e.target.value)}/></label>
            <label className="amount-label" htmlFor="trade-price">Price for the whole order in Cash<input id="trade-price" inputMode="decimal" placeholder="12.5" autoComplete="off" value={price} disabled={!!busy || view.state !== "ready"} onChange={e => setPrice(e.target.value)}/></label>
          </div>
          <button className="btn" disabled={!!busy || view.state !== "ready"}>{busy || (view.state === "ready" ? "Encrypt & offer" : view.txs?.offer ? "Order sealed" : "Preparing account…")}</button></form>
        {opened && <div className="demo-result"><span className="demo-result-label">{opened.filled ? "Filled. You received" : "Above the taker's limit. Nothing moved. You received"}</span><strong>{fmtQor(opened.reads[0].value)} Cash</strong><span>Native left in your balance · {fmtQor(opened.reads[1].value)} QOR{opened.filled ? "" : " · your size stays escrowed in order #" + order.id + " until the maker cancels"}</span><span>Opened in this tab by committee nodes {opened.reads[0].nodes.join(", ")}</span></div>}
        <Progress items={steps} steps={progress}/>
        {view.txs && <details><summary>Transaction evidence</summary>
          <p>Account funding <Tx hash={view.txs.grant}/> · Window <Tx hash={view.txs.window}/> · Seal key <Tx hash={view.txs.bind}/></p>
          <p>Wrap <Tx hash={view.txs.wrap}/> · Desk operator <Tx hash={view.txs.operator}/> · Order <Tx hash={view.txs.offer}/></p>
          {view.txs.fill && <p>Taker limit <Tx hash={view.txs.accept}/> · Fill <Tx hash={view.txs.fill}/> · Private reads {view.reads.map(r => <Tx key={r.hash} hash={r.hash}/>)}</p>}
          {trade.takerOpening && <p>The demo taker opened its own Native balance with its key · request <Tx hash={trade.takerOpening.hash}/> · nodes {trade.takerOpening.nodes.join(", ")} · value withheld</p>}
          <p>Timing · session {seconds(state.current?.clicked, remote.account?.updated)} · order {seconds(state.current?.offerAt, remote.offer?.at)} · settlement {seconds(remote.offer?.at, remote.fill?.at)} · results opened {seconds(remote.fill?.at, opened?.reads[1]?.openedAt)}</p>
        </details>}
        {view.error && <p className="setup" role="status">{view.error}</p>}
      </>}
      </div><aside className="demo-side"><SigningStage sign={sign}/></aside></div>
      {error && <p className="setup" role="alert">{error}</p>}
    </section>
    {chainRows.length > 0 && <ChainSees rows={chainRows} scans={scans}/>}
  </>;
}
