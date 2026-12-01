// Exercise a fresh ceremony without replacing any deployment. Keep only the public observations.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { setup } from "../../packages/node/src/setup.mjs";
const hashFile = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
let proof;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-custody-"));
try {
  const info = setup("local", {dataRoot:tmp});
  const root = path.join(tmp,"local"), keys = path.join(root,"keys");
  assert.equal(info.custody.dealerExited, true);
  const nodes = info.nodes.map(({index, kemPublicKeyHash}) => {
    const probe = JSON.parse(execFileSync(process.execPath, ["scripts/privacy/custody-node.mjs","local","node"+index,root],{encoding:"utf8"}));
    assert.equal(probe.kemPublicKeyHash,kemPublicKeyHash);
    probe.rejectedSiblingEnvelopes = [];
    for (const sibling of info.nodes.filter(n => n.index !== index)) {
      const role = "node" + sibling.index;
      const result = JSON.parse(execFileSync(process.execPath, ["scripts/privacy/custody-node.mjs","local","node"+index,root,"--reject-sibling",role],
        {input:fs.readFileSync(path.join(keys,role,"shares.sealed")),encoding:"utf8"}));
      assert.equal(result.rejected,role);
      probe.rejectedSiblingEnvelopes.push(role);
    }
    probe.sealedEnvelopeSha256 = hashFile(path.join(keys,"node"+index,"shares.sealed"));
    return probe;
  });
  assert.equal(new Set(nodes.map(n => n.kemPublicKeyHash)).size,3);
  const files = fs.readdirSync(keys,{recursive:true}).filter(f => /shares\.json$|client_key\.bin$/.test(f));
  assert.deepEqual(files,[]);
  proof = {format:"fhish-dealer-rehearsal/v1", measuredAt:new Date().toISOString(), keySetId:info.keySetId,
    scope:"Disposable local rehearsal for Diana. The hosted deployment retains its existing key set.",
    publicKeyKeccak256:info.tfhe.compact_key_keccak256, crsKeccak256:info.tfhe.crs_keccak256,
    ...info.custody, plaintextOrClientKeyFiles:files, nodes};
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
assert.equal(fs.existsSync(tmp),false);
proof.rehearsalDirectoryRemoved = true;
proof.limits = "Process exit and directory removal are observed. The transcript cannot establish physical erasure or exclude a malicious dealer.";
if (process.argv[2]) fs.writeFileSync(process.argv[2],JSON.stringify(proof,null,2)+"\n");
console.log("Verified dealer exit, three authenticated share loads and removal of the rehearsal directory");
