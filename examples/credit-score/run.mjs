import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, core, decision}) {
  const model = await A.deploy("ExampleScore",[...core,A.address,[3n],2n,20n]);
  const feature = await model.input(7n);
  const applied = await model.write("submit",[[feature.handle],[feature.proof]]);
  assert.equal(await decision(applied),1n);
  const id = await model.read("latest",[A.address]);
  const [,score,,settled,approved] = await model.read("applications",[id]);
  assert.ok(settled && approved);
  assert.equal(await A.open(score),23n);
  return {request:String(id),approved,score:"23"};
}

await runExample(import.meta.url, networks, run);
