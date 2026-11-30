import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B, pub, until}) {
  const cash = await A.token(), maturity = await pub.getBlockNumber()+30n;
  const estate = await A.deploy("PrivateInheritance",[cash.address,B.address,maturity]);
  await cash.amount("privateMint",[A.address],12n);
  await cash.write("setOperator",[estate.address,2n**48n-1n]);
  await estate.write("fund",[await estate.input(12n)]);
  await until(maturity);
  const heir = B.contract("PrivateInheritance",estate.address);
  await heir.write("claim");
  await assert.rejects(heir.write("claim"),/revert/i);
  assert.equal(await B.open(await cash.read("confidentialBalanceOf",[B.address])),12n);
  return {inherited:"12"};
}

await runExample(import.meta.url, networks, run);
