import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, B, pub, until, decision}) {
  const cash = await A.token(), goods = await A.token();
  await cash.amount("privateMint",[B.address],10n);
  await goods.amount("privateMint",[A.address],1n);
  const end = await pub.getBlockNumber()+100n;
  const sale = await A.deploy("ExampleAuction",[cash.address,goods.address,10n,end]);
  await goods.write("setOperator",[sale.address,2n**48n-1n]);
  await B.contract("FhishToken",cash.address).write("setOperator",[sale.address,2n**48n-1n]);
  await sale.write("list",[await sale.input(1n)]);
  const buyer = B.contract("ExampleAuction",sale.address);
  await buyer.write("bid",[await buyer.input(7n)]);
  await until(end);
  assert.equal(await decision(await sale.write("close")),1n);
  await sale.write("settleBid",[B.address]);
  await sale.write("collectLot");
  assert.equal(await B.open(await goods.read("confidentialBalanceOf",[B.address])),1n);
  assert.equal(await A.open(await cash.read("confidentialBalanceOf",[A.address])),7n);
  return {winningBid:"7",lot:"1"};
}

await runExample(import.meta.url, networks, run);
