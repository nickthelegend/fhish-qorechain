import assert from "node:assert/strict";
import {test} from "node:test";
import {mldsa87} from "@qorechain/pqc";
import {toHex} from "viem";
import {inputProofDomain} from "../src/shared.mjs";
import {signDigest} from "../src/lib.mjs";
import {genesis,recordDigest,verifyRecord,checkProof} from "../src/proof-log.mjs";
test("a log signature binds its position, policy, proof, domain and verdict", () => {
  const keys = mldsa87.keygen();
  const pub = toHex(keys.publicKey);
  const address = "0x"+"01".repeat(20);
  const dep = {chainId:9800,executor:address,inputProofScheme:"fhish-tfhe-zkv2-1",inputKeyHash:genesis,inputCrsHash:genesis};
  const row = {sequence:1,previous:genesis,checkedAt:"2026-12-01T00:00:00.000Z",chainId:9800,executor:address,
    scheme:dep.inputProofScheme,keyHash:genesis,crsHash:genesis,user:address,app:address,ty:5,proofSha256:genesis,verdict:"accepted"};
  row.metadata = inputProofDomain(row);
  row.digest = recordDigest(row);
  row.signature = signDigest(keys.secretKey,row.digest);
  verifyRecord(row,genesis,1,dep,pub);
  for (const change of [{previous:row.digest},{verdict:"rejected"},{user:"0x"+"02".repeat(20)},
    {proofSha256:row.digest},{sequence:2},{crsHash:row.digest}]) {
    assert.throws(() => verifyRecord({...row,...change},genesis,1,dep,pub));
  }
  assert.throws(() => verifyRecord(row,genesis,1,dep,toHex(mldsa87.keygen().publicKey)));
});
test("verifier setup failure cannot produce a signed rejection", () => {
  assert.throws(() => checkProof("/nonexistent-fhish-verifier","/","/absent",5,genesis),/unavailable/);
});
