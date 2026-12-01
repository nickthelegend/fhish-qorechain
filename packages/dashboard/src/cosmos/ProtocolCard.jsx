import "./protocol-card.css";

export default function ProtocolCard() {
  return <section className="cx-feature"><div className="v-wrap">
    <a href="#/cosmos"><img src="/art/bridge.webp" loading="lazy" alt=""/><div>
      <h2>One protocol, <em>two VMs.</em></h2>
      <p>Solidity and CosmWasm use the same TFHE keys, coprocessor and ML-DSA-87 batch signer. Follow their shared payment proof.</p>
      <span>Open the Cosmos ledger ↗</span>
    </div></a></div></section>;
}
