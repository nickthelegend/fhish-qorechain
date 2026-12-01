// Reconstruct Diana's closed workstation epoch from public executor and settlement events.
// Run on Apple Silicon with FHISH_ENGINE built from 87193a1 and the public server_key.bin.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {abi, chainIndex, clients, Engine, leaf, loadDeployment, merkleRoot, operandHandles} from "../../packages/node/src/lib.mjs";
import {replayOperation} from "../../packages/node/src/watchtower.mjs";

const [keys, output] = process.argv.slice(2);
if (!keys || !output || process.platform !== "darwin" || process.arch !== "arm64") {
  throw Error("Run on Darwin arm64: node deploy/vps/replay-workstation.mjs PUBLIC_KEY_DIRECTORY OUTPUT.json");
}
async function checksum(file, algorithm) {
  const hash = createHash(algorithm);
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
const dep = loadDeployment("diana");
const binary = process.env.FHISH_ENGINE;
if (!binary) throw Error("Set FHISH_ENGINE to the workstation evaluator built from 87193a1");
// Rayon pool size affects tfhe-rs carry propagation and the resulting ciphertext bytes.
process.env.RAYON_NUM_THREADS = "2";
const engineSha256 = await checksum(binary,"sha256");
const keySetId = await checksum(path.join(keys,"server_key.bin"),"sha3-256");
const {pub} = clients("diana");
if (keySetId !== dep.keySetId || await pub.getChainId() !== 9800) throw Error("Wrong Diana key or network");
const index = await chainIndex(pub,dep);
const count = await pub.readContract({address:dep.settlement,abi:abi("FhishSettlement"),functionName:"batchCount",blockNumber:BigInt(index.head)});
if (Number(count) !== index.batches.length) throw Error("Incomplete settlement index");
const batches = index.batches.slice(0,49);
if (batches.length !== 49 || batches.at(-1).tx !== "0x8bdb5b2881a56bb89f71585fdd19a6b7b860ef89da1fc8b0f321bb365a90c108") {
  throw Error("Workstation checkpoint boundary differs from Diana");
}
const ops = new Map(index.ops.map(op => [op.seq,op]));
const claims = new Map();
const rows = [];
const store = fs.mkdtempSync(path.join(os.tmpdir(),"fhish-epoch-replay-"));
const engine = new Engine({keys,store,binary});
try {
  await engine.start();
  for (const [i,batch] of batches.entries()) {
    if (batch.id !== i || batch.toSeq - batch.fromSeq + 1 !== batch.leaves.length ||
        merkleRoot(batch.leaves.map(l => leaf(l.seq,l.result,l.digest))) !== batch.root) throw Error("Invalid batch " + i);
    const recomputed = [];
    for (const l of batch.leaves) {
      const op = ops.get(l.seq);
      if (!op || op.result !== l.result) throw Error("Missing executor event " + l.seq);
      // A replacement range overwrites previous claims in sequence order.
      for (const h of operandHandles(op)) {
        if (!claims.has(h) || claims.get(h).seq >= l.seq) throw Error("Missing historical operand for " + l.seq);
      }
      recomputed.push(await replayOperation(op,h => claims.get(h).digest,engine,
        "https://fhish-api.201-18-198-162.sslip.io/replay",store));
      claims.set(l.result,l);
    }
    rows.push({id:i,tx:batch.tx,root:batch.root,fromSeq:batch.fromSeq,recomputed});
    console.error("Replayed batch",i,"differences",recomputed.filter((d,k) => d !== batch.leaves[k].digest).length);
  }
  const transcript = {chainId:9800,settlement:dep.settlement,keySetId,platform:"darwin-arm64",
    engineSha256,engineSource:"87193a1038ad2c2ebe4daeda91e27b9b196d2e50",rayonThreads:2,
    indexedBlock:index.head,completedAt:new Date().toISOString(),rows};
  fs.writeFileSync(output,JSON.stringify(transcript,null,2)+"\n",{flag:"wx"});
} finally {
  engine.stop();
  fs.rmSync(store,{recursive:true,force:true});
}
