// MIT · Copyright (c) 2026 Nivesh Gajengi
// Publish ciphertext commitments where available. Blind legacy values to prevent a dictionary
// lookup on small balances or votes. The opening secret stays in the operator's ignored data.
import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../",import.meta.url));
const digestPattern = /^0x[0-9a-f]{64}$/i;
export const isRedacted = v => {
  if (v?.redacted !== true) return false;
  const fields = Object.keys(v);
  const commitments = fields.filter(k => k === "ciphertextDigest" || k === "commitment");
  return commitments.length === 1 && digestPattern.test(v[commitments[0]]) &&
    fields.every(k => k === "redacted" || k === commitments[0] ||
      k === "sampleCount" && Number.isSafeInteger(v.sampleCount) && v.sampleCount >= 0);
};
const prose = [
  [/^alice encrypts [\d.]+ QOR/, "Alice encrypts a private payment amount"],
  [/^alice tries to send [\d.]+ QOR/, "Alice submits an over-balance transfer"],
  [/sets an encrypted [\d.]+ QOR limit/, "Alice funds the mandate and sets an encrypted limit"],
  [/^mandate: the agent pays bob [\d.]+/, "The agent submits three payments under the mandate"],
  [/confirmed zero remaining debt|cash handle gave Bob \d+ units/i, "The nodes opened the loan balances after liquidation"],
  [/encrypt\(\d+n\)/, "Fetch the public key and encrypt the input"],
  [/envelopes, and value \d+/, "Check final Merkle inclusion and open the signed envelopes"],
];
const privateScalars = new Set(["asked","aliceScore","bobBalance","knownValue"]);
const exampleFields = new Set("paid remaining base quote issuerUnits recipientUnits allowance score claimed inherited collateral debt salary winningBid lot".split(" "));
function salt() {
  const dir=path.join(root,".data","publication");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,"commitment.secret");
  try { fs.writeFileSync(file,randomBytes(32),{flag:"wx",mode:0o600}); }
  catch(e) { if(e.code!=="EEXIST") throw e; }
  return fs.readFileSync(file);
}
export function publicReport(name,input,{check=false,handles={}}={}) {
  const faults=[];
  let key;
  function hide(value,parent,location) {
    if (isRedacted(value)) return value;
    faults.push(location);
    if (check) return value;
    const ct=parent.ctDigest ?? parent.finalDigest ?? parent.settledDigest ?? parent.digest ?? parent.inputs?.[0]?.ctDigest ?? handles[parent.handle];
    if (digestPattern.test(ct)) return {redacted:true,ciphertextDigest:ct};
    key ??= salt();
    const commitment="0x"+createHmac("sha256",key).update(JSON.stringify([name,location,value])).digest("hex");
    return {redacted:true,commitment};
  }
  function walk(item,loc) {
    if (isRedacted(item)) return item;
    if (item?.redacted === true) throw Error(name+" has a malformed redaction at "+loc);
    if (typeof item==="string") {
      const note=prose.find(([pattern])=>pattern.test(item));
      if (note) {
        const original=hide(item,{},loc);
        return check ? item : note[1]+" (redacted · "+original.commitment+")";
      }
      return item;
    }
    if (Array.isArray(item) && (loc.endsWith("/otherKnownIntegers") || name==="judge-validator-rerun.json" && loc==="/balances"))
      return item.map((v,i)=>hide(v,{},loc+"/"+i));
    if (Array.isArray(item) && loc.includes("/commonValuePresence/")) {
      return {sampleCount:item.length,...hide(item,{},loc)};
    }
    if (Array.isArray(item)) return item.map((v,i)=>walk(v,loc+"/"+i));
    if (!item || typeof item!=="object") return item;
    const out={};
    for (const [k,v] of Object.entries(item)) {
      const at=loc+"/"+k;
      const ballot=/\/vote\/(true|false)$/.test(k);
      if (ballot) faults.push(at);
      const field=ballot ? k.replace(/(true|false)$/,"redacted-"+v.inputs[0].ctDigest) : k;
      const inExample = name==="consumer-install.json" && loc.endsWith("/value") && exampleFields.has(k);
      const scalar = typeof v!=="object" || isRedacted(v);
      const privateValue = k==="value" && (item.nodes || item.handle && !item.receiptHash || item.step || item.settledDigest);
      const privateUnits = k==="units" && item.nodes && item.handle;
      const balance = ["alice","bob","remaining"].includes(k) && item.step && scalar;
      const vector = loc.endsWith("/distinctiveUint64") || k==="knownInput" && typeof v!=="string";
      out[field]=privateValue || privateUnits || balance || inExample || privateScalars.has(k) || vector
        ? hide(v,item,at) : walk(v,at);
    }
    return out;
  }
  const report=walk(input,"");
  if (check && faults.length) throw Error(name+" contains "+faults.length+" unredacted fields; first at "+faults[0]);
  return report;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const dir=path.join(root,"docs/proof"), write=process.argv.includes("--write");
  const state=path.join(root,".data/diana/coprocessor/state.json");
  const handles=write && fs.existsSync(state) ? Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(state)).handles).map(([h,d])=>[h,"0x"+d.replace(/^0x/,"")])) : {};
  let count=0;
  for (const name of fs.readdirSync(dir).filter(n=>/\.(json|md)$/i.test(n))) {
    const file=path.join(dir,name), raw=fs.readFileSync(file,"utf8");
    if (name.endsWith(".md")) {
      if (prose.some(([pattern])=>pattern.test(raw)) || /(?:opened|knownValue|private (?:amount|balance|score|bid)|decrypted (?:value|balance))\s*[:=\x60 ]+\d/im.test(raw))
        throw Error("Review private value in "+name);
    } else {
      const before=JSON.parse(raw), result=publicReport(name,before,{check:!write,handles:name.includes("diana")?handles:{}});
      if (write && JSON.stringify(before)!==JSON.stringify(result)) {
        const indent=raw.match(/\n( +)"/)?.[1].length ?? 2;
        fs.writeFileSync(file,JSON.stringify(result,null,indent)+(raw.endsWith("\n")?"\n":""));
      }
    }
    count++;
  }
  console.log(count+" published JSON/Markdown files "+(write?"processed":"scanned; no labeled private openings or known disclosure phrases"));
}
