// Persistent read-only replay of the entire Diana settlement, including invalidated history.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import {createHash} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {abi, chainIndex, clients, Engine, engineBinary, leaf, loadDeployment, merkleRoot, operandHandles, send} from "../../packages/node/src/lib.mjs";
import {replayOperation, watchtowerOperations} from "../../packages/node/src/watchtower.mjs";
import {linux, workstation, workstationRow, replayReport, recordCalldata} from "./replay-epochs.mjs";

const deployment = loadDeployment("diana");
const {pub} = clients("diana");
const dir = "/repo/.data/diana/watchtower";
const keys = "/repo/.data/diana/keys/tfhe";
const store = path.join(dir,"ct");
const checkpoint = path.join(dir,"replay.json");
const engine = new Engine({keys,store});
const engineSha256 = createHash("sha256").update(fs.readFileSync(engineBinary())).digest("hex");
const keySetId = JSON.parse(fs.readFileSync(path.join(keys,"key_set.json"))).key_set_id;
if (keySetId !== deployment.keySetId || await pub.getChainId() !== 9800) throw Error("Wrong replay deployment");
const serverKeyHash = createHash("sha3-256");
for await (const chunk of fs.createReadStream(path.join(keys,"server_key.bin"))) serverKeyHash.update(chunk);
if (serverKeyHash.digest("hex") !== keySetId || engineSha256 !== linux.replayEngineSha256 ||
    process.env.RAYON_NUM_THREADS !== "1") throw Error("Evaluator, thread count or evaluation key differs from the VPS epoch");
const transcript = JSON.parse(fs.readFileSync(new URL("./watchtower-workstation-diana.json",import.meta.url)));
if (transcript.chainId !== 9800 || transcript.settlement !== deployment.settlement || transcript.keySetId !== keySetId ||
    transcript.engineSha256 !== workstation.replayEngineSha256 || transcript.platform !== workstation.platform ||
    transcript.engineSource !== workstation.engineSource || transcript.rayonThreads !== workstation.replayRayonThreads ||
    transcript.rows.length !== workstation.throughBatch+1) {
  throw Error("Wrong workstation replay transcript");
}
fs.mkdirSync(store,{recursive:true});
const scope = [1,9800,deployment.settlement,keySetId,engineSha256].join("/");
const previous = fs.existsSync(checkpoint) && JSON.parse(fs.readFileSync(checkpoint));
const rows = previous?.scope === scope ? previous.rows : {};
const status = {network:"diana",chainId:9800,settlement:deployment.settlement,keySetId,engineSha256,
  mode:"read-only",phase:"starting",indexedBlock:null,observedBatches:null,lastCompletedAt:null,lastError:null};
let batches = [];
let workstationRows = new Map();
function report() {
  return replayReport(status,batches,workstationRows,rows);
}
const server = http.createServer((req,res) => {
  if (req.method !== "GET" || req.url !== "/status") return send(res,404,{error:"Unknown route"});
  return send(res,200,report());
});
await engine.start();
engine.proc.once("exit", () => process.exit(1));
server.listen(8713,"0.0.0.0");
for (const sig of ["SIGINT","SIGTERM"]) process.once(sig,() => {engine.stop(); server.close(); process.exit(0);});
const settlementAbi = abi("FhishSettlement");
async function poll() {
  const index = await chainIndex(pub,deployment);
  const count = Number(await pub.readContract({address:deployment.settlement,abi:settlementAbi,functionName:"batchCount",blockNumber:BigInt(index.head)}));
  if (count !== index.batches.length || index.batches.some((b,i) => b.id !== i || b.toSeq-b.fromSeq+1 !== b.leaves.length ||
      merkleRoot(b.leaves.map(l => leaf(l.seq,l.result,l.digest))) !== b.root)) {
    throw Error("Incomplete Diana event range");
  }
  const needsReplay = batch => rows[batch.id]?.tx !== batch.tx || rows[batch.id].unavailable.length > 0;
  const {ops, errors} = await watchtowerOperations(pub,deployment,index,
    index.batches.filter(b => b.id <= workstation.throughBatch || needsReplay(b)));
  workstationRows = new Map(index.batches.filter(b => b.id <= workstation.throughBatch)
    .map(b => [b.id,workstationRow(b,transcript.rows[b.id],ops)]));
  batches = index.batches;
  Object.assign(status,{phase:"replaying",indexedBlock:index.head,observedBatches:count,lastError:null});
  const claims = new Map();
  const pending = [];
  for (const batch of batches) {
    const cached = rows[batch.id];
    const fresh = cached?.tx !== batch.tx;
    const retry = needsReplay(batch);
    const tasks = [];
    for (const leaf of batch.leaves) {
      if (retry) {
        const op = ops.get(leaf.seq);
        const operands = new Map();
        for (const handle of op ? operandHandles(op) : []) {
          const claim = claims.get(handle);
          if (claim && claim.seq < leaf.seq) operands.set(handle,claim.digest);
        }
        tasks.push({leaf,op,operands});
      }
      // Resolve operands at the original posting, before any later replacement.
      claims.set(leaf.result,leaf);
    }
    if (retry) pending.push({batch,tasks,fresh});
  }
  // Check new postings first so a long historical backfill does not starve live challenges.
  pending.sort((x,y) => Number(y.fresh)-Number(x.fresh) || y.batch.id-x.batch.id);
  const started = Date.now();
  for (const [i,{batch,tasks}] of pending.entries()) {
    const row = {tx:batch.tx,matched:0,differences:[],unavailable:[]};
    for (const {leaf,op,operands} of tasks) {
      try {
        if (op?.result !== leaf.result) throw Error(errors.get(leaf.seq) ?? "Missing matching executor operation");
        recordCalldata(row,op);
        const recomputed = await replayOperation(op,handle => {
          if (!operands.has(handle)) throw Error("Missing historical operand");
          return operands.get(handle);
        },engine,"http://coprocessor:8701",store);
        if (recomputed === leaf.digest) row.matched++;
        else row.differences.push({seq:leaf.seq,op:op.op,posted:leaf.digest,recomputed});
      } catch (error) {
        row.unavailable.push({seq:leaf.seq,error:error.message.slice(0,200)});
      }
    }
    rows[batch.id] = row;
    fs.writeFileSync(checkpoint+".tmp",JSON.stringify({scope,rows}));
    fs.renameSync(checkpoint+".tmp",checkpoint);
    if (i+1 < pending.length && Date.now()-started >= 15000 && pending[i+1].fresh) {
      status.phase = "backfilling";
      return;
    }
  }
  status.phase = report().unavailable ? "incomplete" : "following";
  status.lastCompletedAt = new Date().toISOString();
}
while (true) {
  try { await poll(); }
  catch (error) {status.phase="retrying"; status.lastError=error.message.slice(0,220);}
  await delay(status.phase === "backfilling" ? 1000 : 15000);
}
