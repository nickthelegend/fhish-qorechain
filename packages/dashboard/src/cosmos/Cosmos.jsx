import { useCallback, useState } from "react";
import Brand from "../presentation/Brand.jsx";
import { tabs } from "./routes.jsx";
import {
  archiveUrl, explorer, gateTx, headUrl, pageSize, proposalId, proposalUrl, readHead, readParity, readProposal,
  rawUrl, readReceipt, readRegistries, readTransactions, receiptUrl, registryUrl, rest, roleName, roles, short, submitTx, txSearch, useRead,
} from "./diana.js";
import "./cosmos.css";

const number = value => Number(value).toLocaleString("en-US");
const qor = units => (Number(units) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 });
const date = stamp => new Date(stamp).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
const phases = {
  PROPOSAL_STATUS_VOTING_PERIOD: "Voting open", PROPOSAL_STATUS_DEPOSIT_PERIOD: "Taking deposits",
  PROPOSAL_STATUS_PASSED: "Passed", PROPOSAL_STATUS_REJECTED: "Rejected", PROPOSAL_STATUS_FAILED: "Execution failed",
};
const describe = state => state.error ? "REST unavailable" : state.value === null ? "No record" : "Reading Diana…";

function ProofLink({ href, children, ...props }) {
  return <a href={href} target="_blank" rel="noreferrer" {...props}>{children}<span aria-hidden="true"> ↗</span></a>;
}

function Receipt({ state }) {
  const receipt = state.value;
  return <article className="cx-receipt">
    <header><span className="cx-meta">Native receipt book</span><ProofLink href={receiptUrl}>Read REST</ProofLink></header>
    <div className="cx-receipt-body"><img src="/art/bridge.webp" alt=""/><span className="cx-receipt-no">{receipt ? "#" + receipt.id : "—"}</span>
      <h2>{receipt ? receipt.note : describe(state)}</h2></div>
    <footer>{receipt && <span>Block <b>{number(receipt.height)}</b></span>}<ProofLink href={rest + "/cosmos/tx/v1beta1/txs/" + gateTx}>EVM gate transaction</ProofLink></footer>
  </article>;
}

function Governance({ state }) {
  const p = state.value;
  const deposit = p?.total_deposit.find(c => c.denom === "uqor");
  return <section className="cx-section" aria-labelledby="cx-gov"><div className="cx-section-heading"><div><span className="cx-meta">Governance</span>
    <h2 id="cx-gov">Store Fhish Native</h2></div><ProofLink href={proposalUrl}>Proposal {proposalId}</ProofLink></div>
    <p>One Wasm release supplies the settlement, oracle and encrypted token contracts.</p>
    <dl className="cx-facts"><div><dt>Proposal status</dt><dd>{p ? phases[p.status] ?? p.status : describe(state)}</dd></div>
      <div><dt>Voting ends</dt><dd>{p?.voting_end_time ? date(p.voting_end_time) : "—"}</dd></div>
      <div><dt>Proposal deposit</dt><dd>{deposit ? qor(deposit.amount) + " QOR" : "—"}</dd></div></dl>
    {p && p.status !== "PROPOSAL_STATUS_PASSED" && <p className="cx-setup"><b>Native payment setup required.</b> The three Diana contracts need a governance-approved code ID.</p>}
    <div className="cx-links"><ProofLink href={proposalUrl + "/tally"}>Vote tally</ProofLink><ProofLink href={rest + "/cosmos/tx/v1beta1/txs/" + submitTx}>Submission transaction</ProofLink></div>
  </section>;
}

function Registries({ state }) {
  return <section className="cx-section" aria-labelledby="cx-keys"><div className="cx-section-heading"><div><span className="cx-meta">Account registry</span><h2 id="cx-keys">Signing & delivery keys</h2></div></div>
    <p>Diana records each account’s ML-DSA-87 signing key and the ML-KEM-1024 key used for QoreSeal delivery. Open a registration to inspect its public key.</p>
    <div className="cx-key-table"><div className="cx-key-row cx-column-labels"><span>Fhish account</span><span>ML-DSA-87</span><span>ML-KEM-1024</span></div>
      {state.value ? state.value.map(({ role, account, keys }) => <div className="cx-key-row" key={role}>
        <div><b>{roleName(role)}</b><small title={account.qor1}>{short(account.qor1)}</small></div>
        {keys.map((key, i) => <ProofLink key={i} href={registryUrl(i ? "kem" : "account", account.qor1)} aria-label={roleName(role) + (i ? " ML-KEM-1024 " : " ML-DSA-87 ") + key.label} title={key.digest}>
          <span>{key.label}{key.height && <small>#{number(key.height)}</small>}</span></ProofLink>)}</div>)
        : <p role="status">{describe(state)}</p>}
      {state.value?.length === 0 && <p>Setup required. The Fhish deployment has no configured native accounts.</p>}
    </div>
  </section>;
}

function Transactions({ refresh }) {
  const [role, setRole] = useState("deployer");
  const [page, setPage] = useState(1);
  const account = roles.find(([name]) => name === role)?.[1];
  const url = account && txSearch(account.qor1, page);
  const load = useCallback(signal => readTransactions(url, signal), [url]);
  const result = useRead(load, refresh);
  const rows = result.value?.txs;
  const total = result.value?.total;
  const pages = Math.max(1, Math.ceil((total ?? 0) / pageSize));
  return <section className="cx-section" aria-labelledby="cx-txs"><div className="cx-section-heading"><div><span className="cx-meta">Transaction index</span><h2 id="cx-txs">Hybrid signatures</h2></div>
    <label className="cx-select">Signer <select value={role} onChange={e => { setRole(e.target.value); setPage(1); }}>
      {roles.map(([name]) => <option key={name} value={name}>{roleName(name)}</option>)}</select></label></div>
    <p>Diana verified both signatures on these native transactions. Select Testnet in the explorer to inspect a receipt.</p>
    {rows?.length > 0 && <ul className="cx-tx-list">{rows.map(tx => {
      const messages = tx.tx.body.messages;
      const title = messages[0]["@type"].split(".").pop().replace(/^Msg/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
      return <li key={tx.txhash}><ProofLink href={explorer(tx.txhash)}>
        <span><b>{title}{messages.length > 1 && " × " + messages.length}</b><small>Block {number(tx.height)} · {tx.code === 0 ? "Committed" : "Execution failed"}</small></span>
        <code>{short(tx.txhash)}</code></ProofLink></li>;
    })}</ul>}
    <p role="status">{!rows ? describe(result) : !rows.length ? "No verified hybrid transactions on this page." : ""}</p>
    <div className="cx-pagination"><ProofLink href={url}>Index query</ProofLink><div>
      <button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous transaction page">←</button>
      <span>{page} / {total === undefined ? "…" : pages}</span>
      <button disabled={!rows || page >= pages} onClick={() => setPage(page + 1)} aria-label="Next transaction page">→</button></div></div>
  </section>;
}

function RecordedPayment({ refresh }) {
  const { value, error } = useRead(readParity, refresh, 0);
  return <section className="cx-archive"><div className="wrap">
    <div className="cx-meta">Recorded experiment · private validator</div>
    <h2>One payment, <em>two VMs.</em></h2>
    <p>Alice wrapped 5 QOR and sent Bob an encrypted 1.5 QOR. Compare the balances opened by the test committee.</p>
    {value ? <><table><caption className="sr-only">Balances after the recorded payment in QOR</caption><thead><tr><th scope="col">Runtime</th><th scope="col">Alice</th><th scope="col">Bob</th></tr></thead><tbody>
      {[[value.comparison.runtime.evm, value.comparison.evm.balances, "payment.json"], [value.comparison.runtime.native, value.comparison.native.balances, "payment.json"], ["CosmWasm · private QoreChain validator", value.run.balances, "qore-local.json"]].map(([label, balances, file]) =>
        <tr key={label}><th scope="row"><ProofLink href={archiveUrl(file)}>{label}</ProofLink></th>{balances.map((x, i) => <td key={i}>{qor(x)} QOR</td>)}</tr>)}</tbody></table>
      <p className="cx-verdict">{value.matches ? "The input hash, TFHE key set and both balances match across all three runs." : "The archived input, key set or balances differ."}</p>
      <p className="cx-digest">Compact input SHA-256 <code>{value.run.compactInputSha256}</code></p></>
    : <p role="status">{error ? "The archived proof is unavailable." : "Reading the recorded payment…"}</p>}
    <div className="cx-links"><ProofLink href={rawUrl("payment.json")}>Payment comparison</ProofLink><ProofLink href={rawUrl("qore-local.json")}>Validator receipts</ProofLink><ProofLink href="https://github.com/nickthelegend/fhish-qorechain/blob/main/docs/cosmos/README.md#one-protocol-two-vms">Protocol guide</ProofLink></div>
  </div></section>;
}

export default function Cosmos() {
  const [refresh, setRefresh] = useState(0);
  const head = useRead(readHead, refresh, 15000);
  const receipt = useRead(readReceipt, refresh);
  const proposal = useRead(readProposal, refresh);
  const keys = useRead(readRegistries, refresh);
  return <div className="console cx">
    <header className="mast wrap"><Brand context="on QoreChain"/><ProofLink className="network" href={headUrl}><i className={"dot " + (head.value ? "on" : head.error ? "off" : "")}/>
      {head.value ? "Diana / #" + number(head.value) : head.error ? "Diana unavailable" : "Reading Diana…"}</ProofLink></header>
    <div className="tab-bar"><nav className="tabs wrap" aria-label="Application views">{tabs.map(tab => <a key={tab} href={"#/" + tab.toLowerCase()} aria-current={tab === "Cosmos" ? "page" : undefined}>{tab}</a>)}</nav></div>
    <main><section className="cx-hero"><div className="wrap cx-hero-inner"><div>
      <div className="cx-meta">QoreChain Diana · Native lane</div><h1>Cosmos <em>ledger.</em></h1>
      <p>Follow a private credit check from its EVM contract to its Cosmos receipt. Inspect the keys and signatures behind Fhish on Diana.</p>
      <button className="cx-refresh" onClick={() => setRefresh(n => n + 1)}>Refresh chain data <span aria-hidden="true">↻</span></button>
    </div><Receipt state={receipt}/></div></section>
    <div className="cx-paper"><div className="wrap"><Governance state={proposal}/><Registries state={keys}/><Transactions refresh={refresh}/></div></div>
    <RecordedPayment refresh={refresh}/></main>
    <footer className="foot wrap"><span>Fhish on QoreChain</span><a href="/docs/#cross-vm">Cross-VM guide ↗</a><a href="#/">Protocol home ↗</a></footer>
  </div>;
}
