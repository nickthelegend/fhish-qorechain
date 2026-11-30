import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B}) {
  const cash = await A.token(), drop = await A.deploy("ExampleAirdrop",[cash.address]);
  await cash.amount("privateMint",[A.address],15n);
  await cash.write("setOperator",[drop.address,2n**48n-1n]);
  await drop.write("allocate",[B.address,await drop.input(11n)]);
  const recipient = B.contract("ExampleAirdrop",drop.address);
  await recipient.write("claim");
  assert.equal(await drop.read("claimed",[B.address]),true);
  await assert.rejects(recipient.write("claim"),/revert/i);
  assert.equal(await B.open(await cash.read("confidentialBalanceOf",[B.address])),11n);
  return {claimed:"11"};
}

await runExample(import.meta.url, networks, run);
