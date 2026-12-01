import "./protocol-card.css";

export default function ProtocolCard() {
  return <section className="cx-feature"><div className="v-wrap">
    <a href="#/cosmos"><img src="/art/bridge.webp" loading="lazy" alt=""/><div>
      <h2>One protocol, <em>two VMs.</em></h2>
      <p>In the local two-VM payment run, Solidity and CosmWasm used one TFHE key set and evaluator. Deploying Fhish Native on Diana still needs governance approval.</p>
      <span>Open the Cosmos ledger ↗</span>
    </div></a></div></section>;
}
