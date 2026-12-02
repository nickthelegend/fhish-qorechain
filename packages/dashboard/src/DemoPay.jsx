import { useRef, useState } from "react";
import { decodeEventLog, toHex } from "viem";
import { generateSealKeys } from "@qorechain/qoreseal";
import { A, dep, fmtQor, openSealedReceipt, pub, RELAYER, short } from "./lib/fhish.js";
import { batchSignature, batchText, signedInput, SigningStage, TAG, useSigning, windowProof, windowText } from "./SigningStage.jsx";
import { provenInputLabel } from "../../../deploy/web/payment/diana.mjs";
import "./demo-pay.css";

const api = "https://fhish-demo.201-18-198-162.sslip.io";
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function request(session,path,data) {
  const response = await fetch(api+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.credential},body:JSON.stringify(data),signal:AbortSignal.timeout(90000)});
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Demo service unavailable.");
  return result;
}
async function finalClaim(handle,update) {
  const until = Date.now()+8*60*1000;
  while (Date.now()<until) {
    const r = await fetch(RELAYER+"/handle/"+handle,{signal:AbortSignal.timeout(12000)});
    const claim = r.ok && await r.json();
    if (claim?.postedDigest) {
      update("batch","Batch "+claim.batchId+" posted · waiting for finality");
      const args=[BigInt(claim.batchId),BigInt(claim.seq),handle,claim.postedDigest,claim.proof];
      if (await pub.readContract({address:dep.settlement,abi:A.FhishSettlement,functionName:"verifyResult",args})) return claim;
    }
    await wait(3500);
  }
  throw Error("The batch is still pending. Resume to check finality again.");
}
export default function DemoPay() {
  const state = useRef(null), running = useRef(false);
  const [session,setSession]=useState(null), [amount,setAmount]=useState("");
  const [busy,setBusy]=useState(""), [error,setError]=useState(""), [progress,setProgress]=useState({});
  const update=(key,text)=>setProgress(p=>({...p,[key]:text}));
  const sign=useSigning();
  async function run(label,fn) {
    if (running.current) return;
    running.current=true; setBusy(label); setError("");
    try {await fn();} catch(e) {setError(e.shortMessage || e.message);}
    finally {running.current=false;setBusy("");}
  }
  async function start() {
    state.current ??= {credential:toHex(crypto.getRandomValues(new Uint8Array(32))).slice(2),seal:generateSealKeys()};
    const s=state.current;
    sign.begin("window","Post-quantum EVM window for this account",TAG.hybrid);
    const info=await sign.track("bind","Binding your seal key inside the window",TAG.evm,()=>request(s,"/session",{kem:toHex(s.seal.mlkemPublicKey),xkey:toHex(s.seal.x25519PublicKey)}))
      .catch(e=>{sign.fail("window","Session not opened");throw e;});
    if (info.chainId!==9800 || info.token.toLowerCase()!==dep.token.toLowerCase()) throw Error("Demo account belongs to another deployment.");
    if (!info.window) throw Error("Setup required · The demo service did not report this account's window transaction.");
    const w=await sign.track("window","Post-quantum EVM window for this account",TAG.hybrid,()=>windowProof(info.window));
    // Opened when the account was prepared, before this session. Its block is shown, not a wait time.
    sign.done("window",windowText(w),info.window,{window:w,untimed:true});
    sign.done("bind","ML-DSA-87 binding signature in calldata, checked by pqcVerify",info.bind);
    Object.assign(s,{address:info.address,recipient:info.recipient,wrapUnits:info.wrapUnits});setSession(s);
  }
  async function pay() {
    const s=state.current;
    if (!/^0(?:\.\d{1,6})?$/.test(amount)) throw Error("Enter a positive amount up to 0.01 QOR, with up to six decimal places.");
    const units=BigInt((amount.split(".")[1]??"").padEnd(6,"0"));
    if (units<1n || units>BigInt(s.wrapUnits)) throw Error("Enter an amount from 0.000001 to 0.01 QOR.");
    s.input ??= await signedInput(units,s.address,dep.token,sign,"",msg=>update("encryption",msg));
    update("encryption","Encrypted in this browser · "+short(s.input.ctDigest));
    update("payment","Submitting the encrypted transfer to Diana…");
    s.payment ??= await sign.track("evm","Signing and broadcasting confidentialTransfer inside your window",TAG.evm,()=>request(s,"/pay",{handle:s.input.handle,proof:s.input.proof}));
    sign.done("evm","signed by the demo service, mined before it answered",s.payment.hash);
    const receipt=await sign.track("mined","Broadcast → mined",TAG.evm,()=>pub.getTransactionReceipt({hash:s.payment.hash}));
    const transfer=receipt.logs.filter(l=>l.address.toLowerCase()===dep.token.toLowerCase()).map(l=>{try{return decodeEventLog({abi:A.ConfidentialQOR,...l});}catch{return null;}}).find(e=>e?.eventName==="ConfidentialTransfer");
    if (receipt.status!=="success" || transfer?.args.from.toLowerCase()!==s.address.toLowerCase() || transfer.args.to.toLowerCase()!==s.recipient.toLowerCase()) throw Error("Payment receipt does not match this demo.");
    update("payment","Diana block "+receipt.blockNumber+" · "+short(receipt.transactionHash));
    sign.done("mined","block "+receipt.blockNumber.toLocaleString()+" · pqcVerify accepted the gateway attestation on chain",receipt.transactionHash,{untimed:true});
    const handle=transfer.args.fromBalance;
    // Runs beside the finality wait. A failure stops the payment here and a resume checks again.
    const batchCheck = s.batch ??= sign.track("batch","Coprocessor batch with your payment",TAG.pq,()=>batchSignature(handle,receipt.blockNumber))
      .then(b=>{sign.done("batch",batchText(b),b.hash);return b;});
    batchCheck.catch(()=>{if (s.batch===batchCheck) s.batch=null;});
    update("batch","Waiting for the coprocessor to settle your balance…");
    s.claim ??= await finalClaim(handle,update);
    update("batch","Batch "+s.claim.batchId+" · final Merkle proof verified");
    update("read","Requesting your sealed balance…");
    await batchCheck;
    s.read ??= await sign.track("read","Signing your private read inside the window",TAG.evm,()=>request(s,"/read",{}));
    const readReceipt=await pub.getTransactionReceipt({hash:s.read.hash});
    sign.done("read","requestUserDecryption mined in block "+readReceipt.blockNumber.toLocaleString(),s.read.hash);
    const result=await sign.track("open","Committee shares sealed to this tab",TAG.kem,()=>openSealedReceipt(s.address,handle,s.seal,readReceipt,msg=>update("read",msg)));
    sign.done("open","each node's ML-DSA-87 signature verified and its ML-KEM-1024 envelope opened here · nodes "+result.nodes.join(", "));
    if (result.digest!==s.claim.postedDigest || result.value!==BigInt(s.wrapUnits)-units) throw Error("Opened balance differs from the finalized payment.");
    update("read","Opened in this tab with nodes "+result.nodes.join(", "));
    update("nodes",result.nodes.join(", "));
    update("opened",fmtQor(result.value)+" QOR");
  }
  const evidenceRows = [
    ["Payment", session?.payment?.hash],
    ["Private read", session?.read?.hash],
  ].filter(([, hash]) => Boolean(hash));
  return <section className="demo-pay card" aria-labelledby="demo-heading">
    <div className="demo-intro"><div><h2 id="demo-heading">Try it without a wallet</h2>
      <p>Send part of a sponsored 0.01 test QOR balance and open what’s left. Your browser holds the key to the sealed replies.</p><p>{provenInputLabel}</p></div>
      {!session && <button className="btn" disabled={!!busy} onClick={()=>run("Preparing account…",start)}>{busy || "Start demo session"}</button>}
    </div>
    <div className="demo-layout">
      <div className="demo-main">
        {!session ? <div className="demo-empty"><strong>How the sponsored payment works</strong><ol>
          <li>The demo service gives this tab a funded single-use Diana account.</li>
          <li>Your amount is encrypted and proven here, then sent to the project recipient.</li>
          <li>Only this tab holds the key that opens your remaining balance.</li></ol></div> : <>
        <p className="demo-account"><span>Diana account</span><code title={session.address}>{short(session.address,8)}</code><span className="demo-note">Keep this tab open</span></p>
        <form className="demo-form" onSubmit={e=>{e.preventDefault();run("Payment in progress…",pay);}}><label htmlFor="demo-amount">Amount to send in QOR</label>
          <div className="row"><div className="amount-field"><input id="demo-amount" inputMode="decimal" placeholder="0.001" autoComplete="off" value={amount} disabled={!!busy||!!session.input} onChange={e=>setAmount(e.target.value)}/><span aria-hidden="true">QOR</span></div>
          <button className="btn" disabled={!!busy||!!progress.opened}>{busy || (progress.opened?"Payment complete":session.input?"Resume payment":"Encrypt & send")}</button></div>
          <p className="demo-hint">From 0.000001 to 0.01 QOR. The amount never leaves this tab unencrypted.</p></form>
        {progress.opened && <div className="demo-result"><span className="demo-result-label">Your remaining balance</span><strong>{progress.opened}</strong><span>Opened in this tab by committee nodes {progress.nodes}</span></div>}
        <ol className="demo-progress" aria-live="polite">{[["encryption","Encryption"],["payment","Diana transaction"],["batch","Settlement"],["read","Sealed decryption"]].map(([key,label])=><li key={key} data-active={!!progress[key]}><strong>{label}</strong><span>{progress[key]||"Waiting"}</span></li>)}</ol>
        {evidenceRows.length > 0 && <details>
          <summary>Transaction evidence</summary>
          {session.input?.handle && <p>{provenInputLabel} · <code>{short(session.input.handle)}</code></p>}
          {evidenceRows.map(([label, hash]) => <p key={label}>{label} <code>{hash}</code></p>)}
        </details>}
        </>}
      </div>
      <aside className="demo-side"><SigningStage sign={sign}/></aside>
    </div>
    {error && <p className="setup" role="alert">{error}</p>}
  </section>;
}
