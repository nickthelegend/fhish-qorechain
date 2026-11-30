import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B}) {
  const t = await A.token("ExampleToken");
  const bt = B.contract("ExampleToken", t.address);
  await t.amount("privateMint",[A.address],20n);
  await t.amount("confidentialTransfer",[B.address],4n);
  await t.amount("approve",[B.address],3n);
  await bt.amount("confidentialTransferFrom",[A.address,B.address],2n);
  assert.equal(await B.open(await bt.read("confidentialAllowance",[A.address,B.address])),1n);
  await t.write("setAuditor",[B.address]);
  const holderBalance = await t.read("confidentialBalanceOf",[A.address]);
  const audit = await bt.write("requestBalanceView",[A.address]);
  assert.equal(await B.audit(holderBalance,audit),14n);
  const wrapper = await A.token("ExampleToken",2);
  await wrapper.write("wrap",[A.address,5n],5n);
  assert.equal(await A.open(await wrapper.read("confidentialBalanceOf",[A.address])),5n);
  assert.equal(await B.open(await bt.read("confidentialBalanceOf",[B.address])),6n);
  return {issuerUnits:"14",recipientUnits:"6",allowance:"1",wrapped:"5"};
}

await runExample(import.meta.url, networks, run);
