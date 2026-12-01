// Verify a snapshot of the public log from its pinned checkpoint, including every native pairing check.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {genesis, sha256, verifyRecord, checkPins, checkProof} from "../node/src/proof-log.mjs";
const {keccak256} = createRequire(new URL("../node/package.json",import.meta.url))("viem");
const dep = JSON.parse(fs.readFileSync(new URL("../../deployments/diana.json",import.meta.url)));
const checkpoint = JSON.parse(fs.readFileSync(new URL("../../docs/proof/proof-checkpoint-diana.json",import.meta.url)));
const [binary,base = checkpoint.api] = process.argv.slice(2);
if (!binary) throw Error("usage: node packages/engine/input_proof.mjs /path/to/input-verifier [API_URL]");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"fhish-proof-log-"));
async function get(route) {
  const res = await fetch(base+route,{signal:AbortSignal.timeout(30000),redirect:"error"});
  if (!res.ok) throw Error(route+" returned "+res.status);
  return res;
}
try {
  const head = await (await get("/proof-checks")).json();
  assert.equal(keccak256(head.publicKey),checkpoint.publicKeyHash,"Unrecognized log signer");
  assert.ok(Number.isSafeInteger(head.sequence) && head.sequence >= checkpoint.sequence,"Truncated log");
  for (const [route,name] of [["/keys/public","public_key.bin"],["/keys/crs","crs.bin"]]) {
    fs.writeFileSync(path.join(tmp,name),Buffer.from(await (await get(route)).arrayBuffer()));
  }
  checkPins(tmp,dep);
  let previous = genesis;
  const totals = {accepted:0,rejected:0};
  for (let seq = 1; seq <= head.sequence; seq++) {
    const row = await (await get("/proof-checks/"+seq)).json();
    verifyRecord(row,previous,seq,dep,head.publicKey);
    if (seq === checkpoint.sequence) assert.equal(row.digest,checkpoint.digest,"Fork at published checkpoint");
    const bytes = Buffer.from(await (await get("/proof-blobs/"+row.proofSha256)).arrayBuffer());
    assert.equal(sha256(bytes),row.proofSha256,"Wrong proof bytes");
    const file = path.join(tmp,"proof.bin");
    fs.writeFileSync(file,bytes);
    assert.equal(checkProof(binary,tmp,file,row.ty,row.metadata),row.verdict,"Verifier disagrees at record "+seq);
    totals[row.verdict]++;
    previous = row.digest;
  }
  assert.equal(previous,head.digest,"Incomplete snapshot");
  console.log(JSON.stringify({publicKeyHash:checkpoint.publicKeyHash,sequence:head.sequence,digest:previous,...totals}));
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
