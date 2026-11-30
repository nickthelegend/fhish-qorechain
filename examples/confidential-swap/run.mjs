import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B}) {
  const base = await A.token(), quote = await A.token();
  const swap = await A.deploy("ExampleSwap",[base.address,quote.address]);
  await base.amount("privateMint",[A.address],8n);
  await quote.amount("privateMint",[B.address],4n);
  await base.write("setOperator",[swap.address,2n**48n-1n]);
  await B.contract("FhishToken",quote.address).amount("approve",[swap.address],3n);
  await swap.write("offer",[B.address,await swap.input(7n),await swap.input(3n)]);
  await B.contract("ExampleSwap",swap.address).write("fill",[0n]);
  assert.equal(await B.open(await base.read("confidentialBalanceOf",[B.address])),7n);
  assert.equal(await A.open(await quote.read("confidentialBalanceOf",[A.address])),3n);
  return {base:"7",quote:"3"};
}

await runExample(import.meta.url, networks, run);
