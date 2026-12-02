import PaymentTimeline from "./PaymentTimeline.jsx";
import Brand from "./presentation/Brand.jsx";
import NativeRegistryLinks from "./presentation/NativeRegistryLinks.jsx";
import { contracts } from "./docs/Deployments.jsx";
import payment from "../../../docs/proof/settlement-recovery-payment-diana.json";
import active from "../../../docs/proof/dealer-anchor-diana.json";
import rehearsal from "../../../docs/proof/dealer-rehearsal-anchor-diana.json";
import "./styles.css";
import "./presentation/site.css";
import "./docs/reader.css";

export const proofDescription = "Verify Diana contract addresses, the batch 89 no-wallet payment, live watchtower and service status, and the anchored key ceremony transcripts.";
const run = payment.runs.find(row => row.batch === 88);
const api = "/api/fhish";
const nativePayment = "FBAFFA4F34507BD4630D958DB9BC1EB5FDFA406D71F437878C72056292EAC02C";

export default function Proof() {
  return <div className="docs">
    <header className="doc-mast"><div className="wrap mast"><Brand context="Diana testnet"/><a className="v-open" href="/docs/">Developer docs ↗</a></div></header>
    <main className="wrap"><article className="doc-body">
      <h1>Diana proof index</h1>
      <section><PaymentTimeline/></section>
      <section><h2>Batch 88 payment</h2>
        <p>Diana finalized the signed-out browser payment in batch 88. The recipient verified replies from nodes {run.verifiedNodes.join(", ")}.</p>
        <p><a href={"https://explore.qore.network/tx/" + nativePayment}>Payment transaction on Diana</a> · <a href={"https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/" + nativePayment}>Native receipt JSON</a></p>
        <p>EVM transaction <code>{run.paymentTx}</code></p>
        <p><a href="/proof/settlement-recovery-payment-diana.json">Browser evidence JSON</a> · <a href={api + "/batch/88"}>Batch 88 leaves</a></p>
      </section>
      <section><h2>Watchtower and service status</h2>
        <p><a href={api + "/watchtower/status"}>Live watchtower status JSON</a> · <a href={api + "/status"}>Live coprocessor status JSON</a> · <a href="/proof/watchtower-epochs-diana.json">Recorded epoch replay</a></p>
        <p><a href="/proof/challenge-watch.mjs">Download the read-only challenge monitor</a> · <a href="/proof/challenge-watch-diana.json">Local Diana check</a> · <a href="https://github.com/nickthelegend/fhish-qorechain/actions/workflows/challenge-watch.yml">GitHub check history</a></p>
      </section>
      <section><h2>Native RDK replay · Batch 67</h2>
        <p>The local QoreChain module committed the six-leaf batch. Diana's native rollup needs 10,000 test QOR of creation stake and 1,000 for layer registration.</p>
        <p><a href="/proof/rdk-67-payload.bin">736-byte payload</a> · <a href="/proof/rdk-67-native-calldata.json">Native call bytes</a> · <a href="/proof/rdk-67-evm-calldata.hex">Mined EVM calldata</a> · <a href="/proof/rdk-67-local-replay.json">Local native receipt</a></p>
      </section>
      <section><h2>Committee encryption keys</h2>
        <NativeRegistryLinks/>
        <p><a href="/proof/qoreseal-native-registry.json">Four native registration receipts and key fingerprints</a></p>
      </section>
      <section><h2>Key ceremony</h2>
        <p>The active key set has a retrospective custody record. The later rehearsal used disposable keys.</p>
        <p><a href={active.readback}>Active key ceremony transaction at height {active.height}</a> · <a href="/proof/dealer-transcript-diana.json">Active transcript</a></p>
        <p><a href={rehearsal.readback}>Rehearsal ceremony transaction at height {rehearsal.height}</a> · <a href="/proof/dealer-rehearsal-diana.json">Rehearsal transcript</a></p>
        <p><a href="/proof/verify-ceremony.mjs">Download the ceremony verifier</a> · <a href="/proof/ceremony-verification-diana.json">Verification output</a></p>
        <p><code>node verify-ceremony.mjs --published</code> hashes both hosted transcripts and compares them with the Diana receipts.</p>
      </section>
      <section><h2>Input-proof verifier CLI</h2>
        <p><a href="/proof/input_proof.mjs">Download the standalone verifier CLI</a> · <a href="/docs/input-proofs/">Input proof verification guide</a></p>
      </section>
      <section><h2>Diana contract addresses</h2>
        <p>Diana EVM chain ID 9800. Each address links to its creation transaction. <a href="/proof/diana.json">Deployment manifest JSON</a></p>
        <dl className="contract-addresses">{contracts.map(([name, record]) => <div key={record.address}>
          <dt>{name}</dt><dd><a href={record.explorer}><code>{record.address}</code></a></dd>
        </div>)}</dl>
      </section>
    </article></main>
  </div>;
}
