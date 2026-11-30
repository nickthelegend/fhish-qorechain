import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B}) {
  const cash = await A.token(), mandate = await A.deploy("ExampleMandate",[cash.address,B.address]);
  await cash.amount("privateMint",[mandate.address],10n);
  await mandate.write("configure",[await mandate.input(8n),await mandate.input(3n)]);
  await mandate.write("setPayee",[A.address,await mandate.input(4n)]);
  const agent = B.contract("ExampleMandate",mandate.address);
  await agent.write("pay",[A.address,await agent.input(5n)]);
  await agent.write("pay",[A.address,await agent.input(3n)]);
  assert.equal(await A.open(await mandate.read("remaining")),5n);
  assert.equal(await A.open(await cash.read("confidentialBalanceOf",[A.address])),3n);
  return {paid:"3",remaining:"5"};
}

await runExample(import.meta.url, networks, run);
