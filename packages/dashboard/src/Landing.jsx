import { InputReceipts } from "./InputReceipts.jsx";
import { useState } from "react";
import ProtocolCard from "./cosmos/ProtocolCard.jsx";
import HeroScene from "./HeroScene.jsx";
import Brand from "./presentation/Brand.jsx";
import { Code } from "./presentation/Code.jsx";
import { cases } from "./presentation/cases.js";
import { explorerTx, useDiana } from "./presentation/diana.js";
import evidence from "./presentation/evidence.json";
import contract from "./presentation/Double.sol?raw";
import run from "../../../docs/proof/diana-e2e.json?url&no-inline";
import "./presentation/site.css";

const steps = [
  ["envelope", "Encrypt on your device", "Your browser encrypts the amount. The gateway checks the input proof and signs an attestation for the contract."],
  ["processor", "Compute under seal", "Solidity describes the operation. The coprocessor evaluates it on ciphertext and commits the results in a signed batch."],
  ["split-key", "Open the result", "An authorized reader combines replies from two nodes. A trusted dealer set up the keys. Testnet demo: one operator runs all three decryption nodes and the coprocessor."],
];
const proofs = [
  ["stamp", "ML-DSA signed batches", "Check the coprocessor’s signature and the Merkle root it committed.", explorerTx(evidence.batch.native)],
  ["coin", "Public withdrawal", "Follow the original token’s public unwrap request against an encrypted balance.", explorerTx(evidence.withdrawal.native)],
  ["permits", "Settlement receipts", "Inspect the final payout, ciphertext digest and signer bitmap.", explorerTx(evidence.receipt.native)],
  ["tower", "Watchtower challenge", "See the committee invalidate a faulty batch and slash the bond.", explorerTx(evidence.ruling)],
  ["nodes", "ML-KEM delivery", "Inspect the private read request and its two-node delivery in the Diana run.", run],
  ["keyhole", "Threat model", "Review the trusted dealer, quorum assumptions and visible metadata.", "/docs/#threat-model"],
];

function Decision({ data, error, retry }) {
  const [selected, setSelected] = useState(0);
  const record = evidence.applications[selected];
  const app = data?.decisions[selected];
  let verdict = "Reading Diana…";
  if (error) verdict = "RPC unavailable";
  else if (data) verdict = !app ? "No application" : !app.decided ? "Awaiting decision" : app.approved ? "Approved" : "Declined";
  return <section className="decision" aria-label="Live encrypted credit decision">
    <header><span className="micro">Encrypted credit check</span><button aria-label="Inspect next application" title="Inspect next application" onClick={()=>setSelected((selected + 1) % evidence.applications.length)}>#{record.id.padStart(2,"0")} ⇄</button></header>
    <div className="decision-body"><div><small>{data ? "Score ≥ " + data.threshold.toLocaleString("en-US") : "Public verdict"}</small><strong role="status">{verdict}</strong></div><span className={"decision-light " + (app?.decided ? "settled" : "")} aria-hidden="true">{app?.decided ? (app.approved ? "✓" : "−") : "·"}</span></div>
    <div className="decision-line"><span>Encrypted score</span><code title={app?.handle}>{app ? app.handle.slice(0,8) + "…" + app.handle.slice(-6) : "—"}</code></div>
    <footer>{error && <button onClick={retry}>Retry read</button>}<a href={explorerTx(record.decision.native)}>View verdict transaction ↗</a></footer>
  </section>;
}

function tiltObject(event) {
  if (event.pointerType === "touch" || !matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
  const card = event.currentTarget;
  const box = card.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  card.style.setProperty("--art-x", (x * 12) + "px");
  card.style.setProperty("--art-y", (y * 10) + "px");
  card.style.setProperty("--art-turn", (x * 7) + "deg");
}

function CaseGallery() {
  const [group,setGroup] = useState("Payments");
  return <section id="applications" className="v-section v-cases"><div className="v-wrap">
    <div className="overline">Application library</div><h2>What will you keep <em>private?</em></h2>
    <div className="case-filters" role="group" aria-label="Filter use cases">{["Payments","Markets","Governance","Interoperability","All"].map(name=><button key={name} aria-pressed={name === group} onClick={()=>setGroup(name)}>{name}</button>)}</div>
    <div className="case-grid">{cases.filter(c=>group === "All" || c[4] === group).map(([id,title,description,art])=><a href={"/docs/#"+id} key={id} onPointerMove={tiltObject}><img src={"/art/"+art+".webp"} loading="lazy" alt=""/><div><h3>{title}</h3><p>{description}</p></div><span aria-hidden="true">↗</span></a>)}</div>
  </div></section>;
}

export default function Landing() {
  const live = useDiana();
  const {data, error} = live;
  return <div className="v-site">
    <header className="v-nav v-wrap"><Brand/><nav aria-label="Site"><a href="#protocol">How it works</a><a href="#applications">Applications</a><a href="#proof">Proof</a><a href="/docs/">Docs</a></nav><a className="v-open" href="#/overview">Open console ↗</a></header>
    <main><section className="v-hero v-wrap"><div className="hero-message">
      <div className="chain-label"><i className={data ? "connected" : ""}/>qorechain-diana <span>/</span> Testnet</div>
      <h1>Compute on<br/><em>sealed data.</em></h1>
      <p>Check a borrower’s eligibility. The contract stores a handle to the encrypted score and publishes the decision.</p>
      <div className="hero-actions"><a className="v-action" href="/docs/#quickstart">Build with Fhish <span>→</span></a><a className="v-link" href="#proof">Inspect the proof ↘</a></div>
    </div><HeroScene><Decision {...live}/></HeroScene></section>
    <section className="v-stats" aria-label="Live Diana network statistics"><div className="v-wrap stats-inner"><div className="stats-label"><span className="overline">Network activity</span><small>{error ? "RPC unavailable" : data ? "Live · Diana" : "Reading Diana…"}</small></div>{[["head","Block height"],["operations","Encrypted operations"],["batches","Posted batches"],["requests","Public decryption requests"]].map(([key,label])=><div key={key}><strong>{data?.[key]?.toLocaleString("en-US") ?? "—"}</strong><small>{label}</small></div>)}</div></section>
    <section id="protocol" className="v-section v-paper"><div className="v-wrap"><div className="overline">How it works</div><h2>From input to <em>answer.</em></h2><ol className="step-grid">{steps.map(([art,title,body],i)=><li key={art} onPointerMove={tiltObject}><div className="object-stage"><img src={"/art/"+art+".webp"} loading="lazy" alt=""/></div><h3><span>0{i+1}</span>{title}</h3><p>{body}</p></li>)}</ol>
      <h3>What a quantum attacker could forge</h3>
      <p>TFHE/LWE protects encrypted values, ML-DSA-87 signs protocol messages, and hybrid ML-KEM-1024 + X25519 protects delivery. These layers provide post-quantum protection. The input-validity proof uses classical pairings. A future quantum attacker could forge that proof without gaining the ability to read the data. A lattice-based proof of knowledge is on the roadmap.</p>
      <InputReceipts/></div></section>
    <ProtocolCard/>
    <CaseGallery/>
    <section id="proof" className="v-section proof-ledger"><div className="v-wrap"><div className="overline">Protocol Builders</div><div className="v-title-row"><h2>Follow the <em>evidence.</em></h2><a className="v-link" href={run}>Diana run log ↗</a></div><div className="proof-grid">{proofs.map(([art,title,body,href])=><a key={art} href={href}><img src={"/art/"+art+".webp"} loading="lazy" alt=""/><div><h3>{title}</h3><p>{body}</p></div><span>↗</span></a>)}</div></div></section>
    <section className="v-section v-paper"><div className="v-wrap build-layout"><div><div className="overline">Solidity quickstart</div><h2>Double a <em>secret.</em></h2><p>Accept an encrypted integer, multiply it by two and let its sender open the result.</p><a className="v-link" href="/docs/#quickstart">Deploy this contract →</a></div><div><Code label="From the repository root">npm pack ./packages/solidity</Code><Code label="Double.sol">{contract.trim().split("\n").slice(1).join("\n")}</Code></div></div></section>
    <footer className="v-footer"><div className="v-wrap"><div><h2>Build your first<br/><em>encrypted app.</em></h2><a className="v-action" href="/docs/">Read the docs →</a></div><img src="/art/rings.webp" alt="" loading="lazy"/></div><div className="v-wrap colophon"><Brand/><span>MIT · © 2026 Nivesh Gajengi</span></div></footer>
    </main></div>;
}
