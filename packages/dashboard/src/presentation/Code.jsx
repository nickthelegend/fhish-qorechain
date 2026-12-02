import { useId, useState } from "react";

export function Code({ label, children }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(children); setStatus("Copied"); }
    catch { setStatus("Select text to copy"); }
  }
  return <div className="source-block"><div className="source-bar"><span>{label}</span><button onClick={copy} aria-label={"Copy " + label}>{status || "Copy"} <span aria-hidden="true">⧉</span></button></div><pre tabIndex="0"><code>{children}</code></pre><span className="sr-only" role="status">{status}</span></div>;
}

// Packed 0.1.0 tarballs on the GitHub release, until the npm registry publish lands.
export const RELEASE = "https://github.com/nickthelegend/fhish-qorechain/releases/download/v0.1.0/";
export const RELEASE_PACKAGES = RELEASE + "fhish-solidity-0.1.0.tgz " + RELEASE + "fhish-sdk-0.1.0.tgz";

export function InstallTabs({ packages = RELEASE_PACKAGES }) {
  const [current,setCurrent] = useState("npm");
  const groupId = useId();
  const managers = ["npm", "pnpm", "yarn"];
  function navigate(event) {
    const index = managers.indexOf(current);
    const target = {ArrowRight:(index+1)%3, ArrowLeft:(index+2)%3, Home:0, End:2}[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setCurrent(managers[target]);
    document.getElementById(groupId + managers[target]).focus();
  }
  return <div className="install">
    <div className="manager-options" role="tablist" aria-label="Package manager">{managers.map(m =>
      <button key={m} id={groupId+m} role="tab" aria-selected={m === current} tabIndex={m===current ? 0 : -1}
        aria-controls={groupId+"panel"} onKeyDown={navigate} onClick={()=>setCurrent(m)}>{m}</button>
    )}</div>
    <div role="tabpanel" id={groupId+"panel"} aria-labelledby={groupId+current}>
      <Code key={current} label="Shell">{current + (current === "npm" ? " install " : " add ") + packages}</Code>
    </div>
  </div>;
}
