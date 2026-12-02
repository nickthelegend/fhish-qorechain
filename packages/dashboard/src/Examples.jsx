// MIT · Copyright (c) 2026 Nivesh Gajengi
// Every example and use-case contract in the published @fhish/solidity package. Vite reads each source file at
// build time, so the page always shows the code that ships. Addresses come from the bundled Diana manifest.
import { useState } from "react";
import { dep, short } from "./lib/fhish.js";
import "./examples.css";

const sources = import.meta.glob("../../solidity/{examples,usecases}/*.sol", { query: "?raw", import: "default", eager: true });
const EXPLORER = "https://explore.qore.network/address/";
const RELEASE = "https://github.com/nickthelegend/fhish-qorechain/blob/main/packages/solidity/";

// Plain-language summary, Diana manifest key and live tab per contract. Files missing here still render,
// described by their own first NatSpec line.
const about = {
  ConfidentialQOR: ["Confidential QOR token", "Wrap native QOR into a balance nobody can read and send encrypted amounts.", "token", "pay"],
  FhishToken: ["Confidential token (ERC-7984 style)", "Encrypted balances, operators and allowances. Deployed on Diana as Native, Cash and Goods.", "Native"],
  SealedAuction: ["Sealed-bid auction", "Bids stay encrypted. Fixed deposits hide even losing bids, and the committee reveals only the winner.", "SealedAuction", "auction"],
  ConfidentialOTC: ["Confidential OTC desk", "A maker offers an encrypted size for an encrypted price. The named taker fills on ciphertexts.", "ConfidentialOTCLive", "trade"],
  PrivatePayroll: ["Private payroll", "Pay a list of employees encrypted salaries in one run.", "PrivatePayroll"],
  PrivateLending: ["Private lending", "Borrow against encrypted collateral. The health factor is computed without decrypting it.", "PrivateLending"],
  PrivateAirdrop: ["Private airdrop", "Allocate encrypted amounts that each recipient claims without revealing them.", "PrivateAirdrop"],
  SalaryBandScore: ["Salary band check", "Check whether an encrypted salary falls in a band. Only the yes or no is revealed.", "SalaryBandScore"],
  EncryptedScore: ["Encrypted credit score", "A public lending model runs on encrypted features. The lender learns only the decision.", "score", "score"],
  SpendMandate: ["Spending mandate", "Encrypted spending-limit primitive used by Hando. Over-limit payments move nothing.", "mandate", "mandate"],
  MultiLimitMandate: ["Multi-limit mandate", "A total budget, a per-payment ceiling and a separate budget for each payee, all encrypted.", "MultiLimitMandate"],
  SecretTally: ["Secret tally", "One encrypted ballot per address. Only the closing total is decrypted.", "SecretTally"],
  BridgeEscrow: ["Bridge escrow", "Locks native QOR on the source side of the witnessed bridge.", "BridgeEscrow"],
  BridgedQOR: ["Bridged QOR", "Mints bridge receipts after an ML-DSA witness attests the lock, then wraps them into an encrypted balance.", "BridgedQOR"],
  BridgeEndpoint: ["Bridge endpoint (base)", "The witness check both bridge contracts inherit. Abstract, so it has no address of its own."],
  TokenApp: ["Token app (base)", "The helper every token use case inherits for attested inputs and transfers. Abstract."],
  IFhishConfidentialToken: ["Confidential token interface", "The ERC-7984-style interface that FhishToken implements."],
};

const files = Object.entries(sources).map(([path, code]) => {
  const name = path.split("/").pop().replace(".sol", ""), folder = path.split("/").at(-2);
  const natspec = /^\/\/\/\s*(.+)$/m.exec(code)?.[1] ?? "";
  const [title, line, key, live] = about[name] ?? [name, natspec];
  const address = key && (dep?.[key] ?? dep?.useCases?.[key]);
  return { name, folder, code, title, line, address, live, lines: code.split("\n").length };
});
const liveOrder = ["pay", "auction", "trade", "mandate", "score"];
const rank = f => f.live ? liveOrder.indexOf(f.live) : f.address ? 10 : 20;
files.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));

const KEYWORDS = new Set("pragma solidity import contract abstract interface library is function modifier event error struct enum mapping returns return if else for while do break continue new delete emit revert require external public internal private view pure payable constant immutable memory storage calldata override virtual using constructor receive fallback unchecked true false".split(" "));
// A small Solidity tokenizer: comments, strings, numbers, keywords and types.
function highlight(code) {
  const out = [], re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*")|(\b0x[0-9a-fA-F]+\b|\b\d[\d_]*\b)|(\b[A-Za-z_]\w*\b)/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const [text] = m;
    const kind = m[1] ? "c" : m[2] ? "s" : m[3] ? "n" : KEYWORDS.has(text) ? "k" : /^(u?int\d*|bytes\d*|bool|address|string|e(?:bool|uint\d+|address)|externalE\w+)$/.test(text) ? "t" : /^[A-Z]/.test(text) ? "y" : null;
    out.push(kind ? <span key={i++} className={"sol-" + kind}>{text}</span> : text);
    last = m.index + text.length;
  }
  out.push(code.slice(last));
  return out;
}

function Source({ file }) {
  const [open, setOpen] = useState(false), [status, setStatus] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(file.code); setStatus("Copied"); } catch { setStatus("Select the text to copy"); }
  }
  return <div className={"example-source" + (open ? " open" : "")}>
    <div className="source-bar"><span>@fhish/solidity/{file.folder}/{file.name}.sol · {file.lines} lines</span>
      <span className="example-source-actions"><button onClick={copy} aria-label={"Copy " + file.name + ".sol"}>{status || "Copy"}</button>
        <button onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Collapse" : "Show all"}</button></span></div>
    <pre tabIndex="0"><code>{highlight(file.code)}</code></pre>
  </div>;
}

export default function Examples() {
  const deployed = files.filter(f => f.address).length;
  return <section className="examples" aria-labelledby="examples-heading">
    <div className="examples-head">
      <div><h2 id="examples-heading">{files.length} contracts in <code>@fhish/solidity</code></h2>
        <p className="sub">{deployed} are deployed on Diana. The source below is read from the package at build time. Install it from the <a href="/docs/quickstart/">quickstart</a>.</p></div>
    </div>
    <div className="examples-grid">{files.map(f => <article key={f.name} className="card example" aria-labelledby={"ex-" + f.name}>
      <header>
        <div><h3 id={"ex-" + f.name}>{f.title}</h3><p>{f.line}</p></div>
        {f.live && <a className={"btn" + (["pay", "auction", "trade"].includes(f.live) ? "" : " ghost")} href={"#/" + f.live}>{["pay", "auction", "trade"].includes(f.live) ? "Try it live" : "Open the " + f.live[0].toUpperCase() + f.live.slice(1) + " tab"}</a>}
      </header>
      <dl className="example-meta">
        <div><dt>Contract</dt><dd><a href={RELEASE + f.folder + "/" + f.name + ".sol"} target="_blank" rel="noreferrer"><code>{f.name}.sol</code></a></dd></div>
        <div><dt>Diana</dt><dd>{f.address ? <a href={EXPLORER + f.address + "?network=testnet"} target="_blank" rel="noreferrer"><code>{short(f.address, 8)}</code></a> : <span>Not deployed on its own</span>}</dd></div>
      </dl>
      <Source file={f}/>
    </article>)}</div>
  </section>;
}
