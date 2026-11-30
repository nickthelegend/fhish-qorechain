import assert from "node:assert/strict";
import { runExample } from "@fhish/sdk/foundry";
import { networks } from "@fhish/solidity";

export async function run({A, core, pub, until, decision}) {
  const end = await pub.getBlockNumber()+30n;
  const poll = await A.deploy("ExampleVoting",[...core,end]);
  const ballot = await poll.input(true);
  await poll.write("vote",[ballot.handle,ballot.proof]);
  assert.equal(await poll.read("voted",[A.address]),true);
  await until(end);
  assert.equal(await decision(await poll.write("close")),1n);
  assert.equal(await poll.read("yesVotes"),1n);
  return {yesVotes:"1"};
}

await runExample(import.meta.url, networks, run);
