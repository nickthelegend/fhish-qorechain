import { useState } from "react";
import HeroScene from "./HeroScene.jsx";
import Fingerprint from "./Fingerprint.jsx";
import { NETWORK, short } from "./lib/fhish.js";
import dockerRun from "../../../docs/proof/docker-e2e.json?url";
import threatModel from "../../../docs/THREAT_MODEL.md?url";

export const networkName = NETWORK === "local" ? "Local devchain" : "Diana testnet";
export function Brand() {
  return <a className="brand" href="/" aria-label="Fhish home"><img src="/art/mark.webp" alt="" /><b>Fhish</b><span>on QoreChain</span></a>;
}

function BatchPrint({ index, error }) {
  const [selected, setSelected] = useState(null);
  const batches = index?.batches ?? [];
  const batch = batches.find((b) => b.id === selected) ?? batches.at(-1);
  return <figure className="batch-print">
    <figcaption><span>Batch fingerprint</span><span>{batch ? `#${String(batch.id).padStart(3, "0")}` : "—"}</span></figcaption>
    {batch ? <Fingerprint root={batch.root} /> : <div className="no-print">{error ? "Connect the deployment to inspect a batch." : index ? "Waiting for the first signed batch." : "Reading settlement events…"}</div>}
    <div className="print-legend"><span>Merkle root</span><code title={batch?.root}>{short(batch?.root, 12)}</code></div>
    {batch && <div className="byte-strip" aria-hidden="true">{batch.root.slice(2).match(/../g).map((v,i) => <i key={i} style={{ opacity: .15 + parseInt(v,16)/300 }} />)}</div>}
    <div className="print-tools"><span>{batch ? `Ops ${batch.fromSeq}–${batch.toSeq} · ${batch.final ? "Final" : batch.status}` : "ML-DSA-87 settlement"}</span>
      {batches.length > 0 && <select aria-label="Inspect batch fingerprint" value={batch.id} onChange={(e) => setSelected(Number(e.target.value))}>{[...batches].reverse().map((b) => <option key={b.id} value={b.id}>Batch #{b.id}</option>)}</select>}
    </div>
  </figure>;
}

const checks = [
  ["Signed batches", "QoreChain checks the coprocessor’s ML-DSA-87 signature and binds each result to a Merkle root.", "Verify"],
  ["Withdrawal", "Unwrap cQOR. The token compares your request with your encrypted balance before it pays.", "Pay"],
  ["Settlement receipts", "Inspect the batch, digest and two committee signers behind a public payout.", "Verify"],
  ["Watchtower", "Replay encrypted operations. A proven wrong result rewinds the batch and costs the relayer its bond.", "Verify"],
  ["ML-KEM delivery", "Open two signed QoreSeal envelopes in your browser to recover your own balance.", "Pay"],
  ["Threat model", "Review the trusted dealer, the two-node collusion threshold and the local chain’s limits.", null],
];
export default function Landing({ index, health, rc, ch, error }) {
  const [limits, setLimits] = useState(false);
  const stats = [[index?.ops.length,"encrypted operations"],[index?.batches.filter(b=>b.final).length,"final batches"],[rc?.length,"settled receipts"],[ch?.filter(c=>c.fraud).length,"fraud proofs won"]];
  return <div className="landing">
    <header className="mast wrap"><Brand /><nav aria-label="Landing navigation"><a href="#protocol">Protocol</a><a href="#proof">Proof</a><a className="docs-link" href="/docs/">Docs</a><a className="btn" href="#/pay">Open app ↗</a></nav></header>
    <main>
      <section className="stage wrap">
        <div className="pitch"><h1>Keep the inputs<br/><em>private.</em></h1>
          <p>Fhish lets QoreChain contracts compute on encrypted balances, votes and scores. Only the people your app authorizes can open a private result.</p>
          <div className="actions"><a className="btn" href="#/pay">Make a private payment <span>↗</span></a><a className="text-link" href="/docs/">Developer docs ↗</a></div>
          <div className="network"><i className={'dot '+(index && !error ? 'on' : '')}/>{networkName} <span> / </span>{error ? "Setup required" : index ? `Block ${index.head}` : "Connecting…"}</div>
        </div>
        <HeroScene><BatchPrint index={index} error={error} /></HeroScene>
      </section>
      <section id="protocol" className="paper"><div className="wrap spread">
        <div><h2>From ciphertext<br/>to <em>settlement.</em></h2><p>Follow an encrypted payment from the browser to a verifiable withdrawal.</p><img className="protocol-box" loading="lazy" src="/art/box.webp" alt="Sealed optical glass processor"/></div>
        <div className="requirements">{checks.map(([title,desc,tab]) => <div key={title}><h3>{title}</h3><p>{desc}</p>{tab ? <a aria-label={`Inspect ${title} in ${tab}`} href={`#/${tab.toLowerCase()}`}>↗</a> : <button aria-label="Read threat model" onClick={()=>setLimits(!limits)} aria-expanded={limits}>{limits ? '−' : '+'}</button>}</div>)}
        {limits && <aside className="trust"><h3>Who can decrypt?</h3><p>The dealer holds the full TFHE key during setup. After the split, one node lacks a share. Two colluding nodes can reconstruct the key. This demo runs all three nodes under one operator.</p><a className="text-link" href={threatModel} download="THREAT_MODEL.md">Download the full threat model ↓</a></aside>}</div>
      </div></section>
      <section id="proof" className="proof wrap"><div className="section-intro"><h2>Proof on <em>chain.</em></h2><a className="text-link" href="#/verify">Open watchtower ↗</a></div>
        <div className="readouts">{stats.map(([v,title])=><div key={title}><strong>{v ?? "—"}</strong><span>{title}</span></div>)}</div>
        <p>{networkName} · {health ? `${health.nodes.filter(Boolean).length}/3 decryption nodes reachable` : error ? "Setup required" : "Checking decryption nodes…"}</p>
        <details><summary>How can I check a result?</summary><p>Open Verify, select a settled result and run Verify. Compare the Merkle inclusion proof with the settlement contract’s answer. Inspect the committee ruling on the invalid batch in the recorded run.</p><a href={dockerRun}>Open recorded Docker run ↗</a></details>
        <details><summary>What has run on Diana?</summary><p>Diana verified the executor and Secret Tally deployments. The live signature check accepts a valid signature and rejects a changed message. The recorded Docker demonstration uses local chain 98000.</p><a href="/docs/#qorechain">Inspect Diana receipts ↗</a></details>
      </section>
      <footer className="cta"><div className="wrap"><h2>Try an encrypted <em>payment.</em></h2><a className="btn" href="#/pay">Open Pay ↗</a></div><div className="wrap credits">MIT · © 2026 Nivesh Gajengi</div></footer>
    </main>
  </div>;
}
