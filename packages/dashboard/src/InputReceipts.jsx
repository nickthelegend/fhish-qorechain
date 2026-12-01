import evidence from "../../../docs/proof/input-verifier-diana.json";
import transcript from "../../../docs/proof/input-verifier-diana.json?url&no-inline";

export function SecurityNotice() {
  return <small>TFHE (LWE), ML-DSA-87 and ML-KEM-1024 are the post-quantum layers. Input proofs use classical pairings. One operator runs all three testnet committee nodes. <a className="v-link" href="/proof/input-verifier-diana.json">Verifier transcript ↗</a></small>;
}

export function InputReceipts() {
  return <p>ZK input proofs are live on Diana. <a href={transcript}>Verifier transcript</a>
    {" · "}<a href={evidence.runs[0].explorer}>Accepted payment</a>
    {" · "}<a href={evidence.rejections.replay.explorer}>Cross-account rejection</a>
    {" · "}<a href={evidence.rejections.ordinary.explorer}>Unsigned-input rejection</a></p>;
}
