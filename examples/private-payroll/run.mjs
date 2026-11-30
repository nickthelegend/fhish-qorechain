import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B}) {
  const cash = await A.token(), payroll = await A.deploy("ExamplePayroll",[cash.address]);
  await cash.amount("privateMint",[A.address],20n);
  await cash.write("setOperator",[payroll.address,2n**48n-1n]);
  const run = "0x"+"01".padStart(64,"0");
  await payroll.write("pay",[run,[B.address],[await payroll.input(9n)]]);
  assert.equal(await payroll.read("processed",[A.address,run]),true);
  assert.equal(await B.open(await cash.read("confidentialBalanceOf",[B.address])),9n);
  return {salary:"9",run};
}

await runExample(import.meta.url, networks, run);
