import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, core, decision}) {
  const model = await A.deploy("ExampleSalaryBand",[...core,A.address,[1n],0n,0n,40n,60n]);
  const inside = await model.amount("checkBand",[],60n);
  assert.equal(await decision(inside),1n);
  const outside = await model.amount("checkBand",[],39n);
  assert.equal(await decision(outside),0n);
  return {atUpperBound:true,belowLowerBound:false};
}

await runExample(import.meta.url, networks, run);
