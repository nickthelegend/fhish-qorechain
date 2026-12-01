// Bonded challenges use only the contract and signer pinned in the deployment.
import assert from "node:assert/strict";
import { parseAbi, parseEventLogs } from "viem";
import { clients, loadDeployment } from "./lib.mjs";
import { leaf, merkleProof, merkleRoot } from "./shared.mjs";

const abi = parseAbi([
  "function batches(uint256) view returns (uint64,uint64,bytes32,bytes32,uint64,uint64,uint8)",
  "function challengeBond() view returns (uint256)",
  "function challenge(uint256,uint64,bytes32,bytes32,bytes32[]) payable returns (uint256)",
  "event BatchLeaves(uint256 indexed batchId,bytes32[] results,bytes32[] digests)",
  "event BatchChallenged(uint256 indexed batchId,uint256 indexed challengeId,uint64 seq,address challenger)",
]);

export async function challengeDifference({pub, wallet, deployment, difference, authorize}) {
  const {batch, seq, posted, recomputed, postingTx} = difference;
  const {address:watcher} = deployment.automatedChallenger;
  assert.equal(await pub.getChainId(), deployment.chainId);
  if (wallet) assert.equal(wallet.account.address.toLowerCase(), watcher.toLowerCase());
  assert.match(recomputed, /^0x[0-9a-f]{64}$/);
  assert.notEqual(posted, recomputed);
  const contract = {address:deployment.settlement, abi};
  const id = BigInt(batch);
  const readBatch = () => pub.readContract({...contract, functionName:"batches", args:[id]});
  const open = async b => b[6] === 1 && (await pub.getBlockNumber()) + 1n < b[5];
  const state = await readBatch();
  if (!await open(state)) return {status:"window closed",batch,seq};
  const [from,to,,root,height] = state;
  assert.ok(BigInt(seq) >= from && BigInt(seq) <= to);
  const [entry, ...extra] = await pub.getLogs({address:contract.address, event:abi.find(e => e.name === "BatchLeaves"),
    args:{batchId:id}, fromBlock:height, toBlock:height, strict:true});
  assert.ok(entry && !entry.removed && !extra.length && entry.transactionHash === postingTx, "Replay posting differs from chain");
  const {results,digests} = entry.args;
  const i = Number(BigInt(seq)-from);
  assert.equal(BigInt(results.length), to-from+1n);
  assert.equal(results.length, digests.length);
  assert.equal(digests[i], posted);
  const leaves = results.map((result,j) => leaf(from+BigInt(j),result,digests[j]));
  assert.equal(merkleRoot(leaves),root);
  const value = await pub.readContract({...contract,functionName:"challengeBond"});
  assert.equal(value, BigInt(deployment.params.challengeBond));
  const args = [id,BigInt(seq),results[i],posted,merkleProof(leaves,i)];
  const call = {...contract,functionName:"challenge",args,value,account:watcher};
  await pub.simulateContract(call);
  if (!wallet) return {status:"dry-run",batch,seq,postingTx,bondWei:String(value)};
  if (authorize) await authorize();
  if (!await open(await readBatch())) return {status:"window closed",batch,seq};
  const estimate = await pub.estimateContractGas(call);
  const gas = estimate * 12n / 10n + 5000n;
  assert.ok(gas <= 1000000n, "Challenge exceeds gas budget");
  const tx = await wallet.writeContract({...call,account:wallet.account,gas});
  const receipt = await pub.waitForTransactionReceipt({hash:tx});
  const events = parseEventLogs({abi,eventName:"BatchChallenged",logs:receipt.logs});
  assert.ok(receipt.status === "success" && events.some(e => e.address.toLowerCase() === contract.address.toLowerCase() &&
    e.args.batchId === id && e.args.seq === BigInt(seq) && e.args.challenger.toLowerCase() === watcher.toLowerCase()),
    "Challenge receipt failed verification: " + tx);
  return {status:"confirmed",batch,seq,postingTx,tx,block:Number(receipt.blockNumber),bondWei:String(value)};
}

export async function challengeDiana(status, candidates, submit) {
  const deployment = loadDeployment("diana");
  const epoch = deployment.evaluatorEpochs.vps;
  assert.ok(status.chainId === 9800 && status.settlement === deployment.settlement &&
    status.engineSha256 === epoch.replayEngineSha256 && status.keySetId === deployment.keySetId, "Wrong Diana replay epoch");
  const reported = status.epochs.find(e => e.id === "vps");
  assert.ok(reported?.fromBatch === epoch.fromBatch && reported.throughBatch === null &&
    reported.replayEngineSha256 === epoch.replayEngineSha256 && reported.replayRayonThreads === epoch.rayonThreads);
  const {pub} = clients("diana");
  let actor, authorize;
  if (submit) {
    const {authorizeChallenge,watcherIdentity} = await import("./challenge-signer.mjs");
    actor = watcherIdentity(process.env.DIANA_CHALLENGER_KEY);
    authorize = () => authorizeChallenge(actor,deployment.settlement);
  }
  const actions = [];
  for (const d of candidates) {
    const row = status.history[d.batch];
    if (d.batch < epoch.fromBatch || d.chainStatus !== "Pending" || d.challengeTx || row.final) continue;
    assert.equal(row.epoch,"vps");
    if (actions.some(a => a.batch === d.batch)) continue;
    actions.push(await challengeDifference({pub,wallet:actor?.wallet,authorize,deployment,
      difference:{...d,postingTx:row.replay.tx}}));
  }
  return actions;
}
