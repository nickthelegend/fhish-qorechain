// Decode the two Diana receipts linked in the watchtower evidence.
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";
const require = createRequire(new URL("../../../packages/dashboard/package.json", import.meta.url));
const {createPublicClient, formatEther, http, parseAbi, parseEventLogs} = require("viem");
const load = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const {dispute} = load("../../../docs/proof/diana-e2e.json");
const {settlement} = load("../../../deployments/diana.json");
const client = createPublicClient({transport: http("https://evm-testnet.qore.host")});
assert.equal(await client.getChainId(),9800);
const abi = parseAbi([
  "event BatchChallenged(uint256 indexed batchId,uint256 indexed challengeId,uint64 seq,address challenger)",
  "event FraudProven(uint256 indexed batchId,uint256 indexed challengeId,bytes32 correctDigest,uint256 payout)",
  "event BatchesInvalidated(uint256 fromBatchId,uint256 toBatchId,uint64 rewoundTo)",
]);
async function events(hash) {
  const receipt = await client.getTransactionReceipt({hash});
  assert.equal(receipt.status,"success");
  assert.equal(receipt.to.toLowerCase(),settlement.toLowerCase());
  return parseEventLogs({abi,logs:receipt.logs.filter(log=>log.address.toLowerCase()===settlement.toLowerCase())});
}
const [challenge, ruling] = await Promise.all([events(dispute.challenge.evmHash), events(dispute.rulingAndInvalidation.evmHash)]);
const opened=challenge.find(e=>e.eventName==="BatchChallenged");
const won=ruling.find(e=>e.eventName==="FraudProven");
const rewind=ruling.find(e=>e.eventName==="BatchesInvalidated");
assert.equal(opened.args.challengeId,won.args.challengeId);
assert.equal(opened.args.batchId,won.args.batchId);
console.log("BatchChallenged      operation " + opened.args.seq + ", batch " + opened.args.batchId);
console.log("Challenger           " + opened.args.challenger);
console.log("FraudProven          Diana block " + won.blockNumber.toLocaleString("en-US"));
console.log("Challenger payout    " + formatEther(won.args.payout) + " QOR");
console.log("BatchesInvalidated   " + rewind.args.fromBatchId + " through " + rewind.args.toBatchId);
