import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B}) {
  const goods = await A.token(), cash = await A.token();
  const lending = await A.deploy("ExampleLending",[goods.address,cash.address,2]);
  await cash.amount("privateMint",[lending.address],20n);
  await goods.amount("privateMint",[B.address],10n);
  await B.contract("FhishToken",goods.address).write("setOperator",[lending.address,2n**48n-1n]);
  const loan = B.contract("ExampleLending",lending.address);
  await loan.write("deposit",[await loan.input(10n)]);
  await loan.write("borrow",[await loan.input(4n)]);
  await loan.write("borrow",[await loan.input(2n)]);
  const [collateral,debt] = await loan.read("positions",[B.address]);
  assert.equal(await B.open(collateral),10n);
  assert.equal(await B.open(debt),4n);
  assert.equal(await B.open(await cash.read("confidentialBalanceOf",[B.address])),4n);
  return {collateral:"10",debt:"4"};
}

await runExample(import.meta.url, networks, run);
