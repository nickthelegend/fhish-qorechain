// Exercise a fresh ceremony without replacing any deployment. Keep only the public observations.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { setup } from "../../packages/node/src/setup.mjs";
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
    return probe;
  });
  assert.equal(new Set(nodes.map(n => n.kemPublicKeyHash)).size,3);
  const files = fs.readdirSync(keys,{recursive:true}).filter(f => /shares\.json$|client_key\.bin$/.test(f));
  assert.deepEqual(files,[]);
  const proof = { measuredAt:new Date().toISOString(), keySetId: info.keySetId, scope:"Fresh disposable local ceremony", ...info.custody, plaintextOrClientKeyFiles:files, nodes };
  if (process.argv[2]) fs.writeFileSync(process.argv[2],JSON.stringify(proof,null,2)+"\n");
  console.log("Verified dealer exit, public output inventory and three authenticated memory-only engine loads");
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
