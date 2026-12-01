import { useState } from "react";

const services = [
  ["Gateway", "/health"], ["Coprocessor", "/status"], ["Watchtower", "/watchtower/status"],
  ["Committee node 0", "/node0/status"], ["Committee node 1", "/node1/status"], ["Committee node 2", "/node2/status"],
];

async function check(path) {
  try {
    const response = await fetch("/api/fhish" + path, {cache:"no-store", signal:AbortSignal.timeout(8000)});
    if (!response.ok) return {message:"Unavailable · HTTP " + response.status};
    const data = await response.json();
    if (path === "/health" && data.chainId === 9800 && Number.isInteger(data.block)) {
      return {message:"Diana block " + data.block.toLocaleString(), online:true};
    }
    if (data.network !== "diana") return {message:"Unexpected network response"};
    if (path === "/watchtower/status" && typeof data.phase === "string") {
      const totals = data.indexedBlock == null ? "Awaiting the first indexed block" :
        "Block " + data.indexedBlock.toLocaleString() + " · " + data.matched + " matched · " + data.differences + " differing · " + data.unavailable + " unavailable";
      return {message:[data.phase, totals, data.lastError].filter(Boolean).join(" · "), online:true};
    }
    if (path === "/status" && data.inputProofScheme) return {message:data.inputProofScheme + " · " + data.batches + " batches", online:true};
    if (path === "/node" + data.node + "/status") return {message:"Node " + data.node + " responding on Diana", online:true};
    return {message:"Unexpected service response"};
  } catch (error) {
    return {message:error.name === "TimeoutError" ? "No response within 8 seconds" : "Service response unavailable"};
  }
}

export default function ServiceStatus() {
  const [busy,setBusy] = useState(false);
  const [results,setResults] = useState([]);
  const [checked,setChecked] = useState("");

  async function refresh() {
    setBusy(true);
    setResults([]);
    setChecked("");
    setResults(await Promise.all(services.map(([,path]) => check(path))));
    setChecked(new Date().toISOString());
    setBusy(false);
  }

  return <div>
    <button className="btn" onClick={refresh} disabled={busy}>{busy ? "Checking Diana…" : "Check Diana services"}</button>
    <p role="status">{checked && "Checked " + checked}</p>
    <dl className="contract-addresses">{services.map(([name,path],i) =>
      <div key={path}><dt>{name}</dt><dd><code>{path}</code>{results[i] && <>
        {" · "}{results[i].message}
        {results[i].online && <a href={"/api/fhish"+path}>Open status JSON ↗</a>}
      </>}</dd></div>
    )}</dl>
  </div>;
}
