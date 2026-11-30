import { useState } from "react";

export function Code({ label, children }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(children); setStatus("Copied"); }
    catch { setStatus("Select text to copy"); }
  }
  return <div className="source-block"><div className="source-bar"><span>{label}</span><button onClick={copy} aria-label={"Copy " + label}>{status || "Copy"} <span aria-hidden="true">⧉</span></button></div><pre tabIndex="0"><code>{children}</code></pre><span className="sr-only" role="status">{status}</span></div>;
}

export function InstallTabs({ packages = "@fhish/solidity @fhish/sdk" }) {
  const [current,setCurrent] = useState("npm");
  return <div className="install"><div className="manager-options" role="group" aria-label="Package manager">{["npm","pnpm","yarn"].map(m => <button key={m} aria-pressed={m === current} onClick={() => setCurrent(m)}>{m}</button>)}</div><Code key={current} label="Shell">{current + (current === "npm" ? " install " : " add ") + packages}</Code></div>;
}
