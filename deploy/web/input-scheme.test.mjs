import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { admitsInput, pinnedInputScheme, provenInputLabel } from "./payment/diana.mjs";
import { receiptInputs } from "../../packages/dashboard/src/lib/receipt-inputs.js";

const dep = JSON.parse(fs.readFileSync(new URL("../../deployments/diana.json",import.meta.url)));
test("the recorded Diana proof requires an explicit, exact scheme declaration", () => {
  const proof = fs.readFileSync(new URL("../../docs/proof/input-verifier-diana.json.proven.bin",import.meta.url));
  const input = {list:"0x"+proof.toString("hex")};
  assert.equal(dep.inputProofScheme,pinnedInputScheme);
  assert.ok(admitsInput({...input,scheme:dep.inputProofScheme}));
  for (const scheme of [undefined,null,"","legacy","ml-dsa-87",pinnedInputScheme+" ",[pinnedInputScheme]]) {
    assert.equal(admitsInput({...input,scheme}),false);
  }
});

test("receipts identify every distinct input, including balances that span policies", () => {
  const height = dep.inputVerification.height;
  const ops = [{seq:1,op:"input",result:"a",block:height-1},{seq:2,op:"input",result:"b",block:height},
    {seq:3,op:"add",result:"c",a:"a",b:"b"},{seq:4,op:"sub",result:"d",a:"c",b:"a"}];
  const result = receiptInputs(ops,"d",dep);
  assert.deepEqual(result.map(row => row.seq),[1,2]);
  assert.match(result[0].proof,/predates/);
  assert.equal(result[1].proof,provenInputLabel);
  assert.equal(receiptInputs(ops.slice(1),"d",dep),null);
});

test("HTTP ingress rejects an undeclared or unsupported scheme on genuine proof bytes", async () => {
  const {spawn} = await import("node:child_process");
  const {once} = await import("node:events");
  const {fileURLToPath} = await import("node:url");
  const service = spawn("python3",[fileURLToPath(new URL("../vps/input-admission.py",import.meta.url)),"127.0.0.1","0"],
    {stdio:["ignore","pipe","inherit"]});
  const stopped = once(service,"exit");
  try {
    const [line] = await once(service.stdout,"data");
    const url = "http://127.0.0.1:"+Number(line.toString().trim())+"/input";
    const list = "0x"+fs.readFileSync(new URL("../../docs/proof/input-verifier-diana.json.proven.bin",import.meta.url)).toString("hex");
    for (const [scheme,expected] of [[undefined,400],["legacy",400],[pinnedInputScheme,200]]) {
      const response = await fetch(url,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({list,user:dep.roles.alice,app:dep.token,ty:5,scheme})});
      assert.equal(response.status,expected);
      if (expected === 400) assert.equal((await response.json()).error,"Expected input proof scheme "+pinnedInputScheme);
    }
  } finally { service.kill();await stopped; }
});
