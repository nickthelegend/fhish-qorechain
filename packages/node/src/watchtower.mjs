// The Fhish watchtower: anyone can run it, it needs no secret except an EVM key to post a bond.
//
// It reads every batch and its leaves from the chain (not from the coprocessor), re-runs every operation with its
// own tfhe-rs engine and the public server key, and compares the ciphertext digest with the one posted. Inputs are
// fetched from the coprocessor's store and accepted only if they hash to the attested digest. With --challenge it
// disputes each mismatch inside the challenge window, which freezes the batch until the committee rules.
import {createHash} from "node:crypto";
import os from "node:os";
import {pathToFileURL} from "node:url";
import {pipeline} from "node:stream/promises";
import fs from "node:fs";
import path from "node:path";
import { decodeFunctionData, encodeAbiParameters, keccak256, parseAbi, parseAbiParameters, toHex, zeroHash } from "viem";
import { Engine, ROOT, NETWORKS, OPS, abi, leaf, merkleRoot, chainIndex, claimFor, clients, engineRequestFor, fetchCiphertext, hx, loadDeployment, log, operandHandles, sha3hex } from "./lib.mjs";

const nativeAbi = parseAbi([
  "function accept((address payee,uint64 price,uint64 expires,bytes32 terms),bytes,bytes,bytes,bytes)",
  "function token() view returns (address)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function confidentialTotalSupply() view returns (bytes32)",
  "function seq() view returns (uint64)",
  "function accAt(uint64) view returns (bytes32)",
  "function producedBy(bytes32) view returns (uint64)",
]);
const handleTypes = parseAbiParameters("uint256,address,uint64,uint8,bytes32,bytes32,bytes32");
const accumulatorTypes = parseAbiParameters("bytes32,uint64,uint8,bytes32,bytes32,bytes32,bytes32");
const hashFields = (types, values) => keccak256(encodeAbiParameters(types, values));
const uint64Word = toHex(5, {size:32});

async function nativeOrder(block) {
  const url = new URL("https://api-testnet.qore.host/cosmos/tx/v1beta1/txs");
  url.searchParams.set("query", "tx.height=" + block);
  url.searchParams.set("limit", "100");
  const response = await fetch(url, {signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error("Diana transaction lookup returned HTTP " + response.status);
  const {tx_responses: txs, total} = await response.json();
  if (txs.length !== Number(total) || txs.some(tx => Number(tx.height) !== block)) {
    throw Error("Incomplete Diana transaction history at block " + block);
  }
  const calls = txs.filter(tx => tx.code === 0).flatMap(tx => tx.tx.body.messages
    .filter(msg => msg["@type"] === "/qorechain.abstractaccount.v1.MsgExecuteEVM")
    .map(msg => ({msg, tx:tx.txhash})));
  if (calls.length !== 1) throw Error("Expected one native EVM call at block " + block);
  const {msg, tx} = calls[0];
  const {functionName, args} = decodeFunctionData({abi:nativeAbi, data:toHex(Buffer.from(msg.data, "base64"))});
  if (functionName !== "accept") throw Error("Unsupported native EVM call at block " + block);
  return {mandate:msg.to, offer:args[0], tx};
}

// The Hando spending rule uses uint64 constants, comparisons, arithmetic and boolean selects.
// Calldata and prior handles only propose preimages. The executor authenticates each one.
function* orderCandidates(price, known) {
  for (const value of [0n, price]) yield [6, toHex(value, {size:32}), uint64Word, zeroHash, 5];
  const numbers = [...known].filter(h => h.endsWith("0501"));
  const bools = [...known].filter(h => h.endsWith("0001"));
  for (const a of numbers) for (const b of numbers) {
    for (const op of [0, 1, 2, 5]) yield [op, a, b, zeroHash, op === 2 || op === 5 ? 0 : 5];
    for (const cond of bools) yield [3, cond, a, b, 5];
  }
}

export function reconstructOrderTransitions(dep, {block, tx, price, before, handles, accumulators}, ops) {
  const known = new Set(handles);
  const recovered = [];
  let attempts = 0;
  for (let i = 1; i < accumulators.length; i++) {
    const seq = before + i;
    const prev = accumulators[i-1], target = accumulators[i];
    const logged = ops.get(seq);
    if (logged) {
      const {op, a, b, c, result} = logged;
      if (logged.block !== block || hashFields(accumulatorTypes, [prev, BigInt(seq), OPS.indexOf(op), a, b, c, result]) !== target) {
        throw Error("Indexed executor transition differs at sequence " + seq);
      }
      known.add(result);
      continue;
    }
    let found;
    for (const [op, a, b, c, type] of orderCandidates(price, known)) {
      if (++attempts > 50000) throw Error("Native candidate search limit at sequence " + seq);
      const hash = hashFields(handleTypes, [BigInt(dep.chainId), dep.executor, BigInt(seq), op, a, b, c]);
      const result = hash.slice(0, -4) + (type === 5 ? "0501" : "0001");
      if (hashFields(accumulatorTypes, [prev, BigInt(seq), op, a, b, c, result]) === target) {
        found = {seq, op:OPS[op], a, b, c, result, block, nativeTx:tx};
        break;
      }
    }
    if (!found) throw Error("No calldata preimage for executor transition " + seq);
    recovered.push(found);
    known.add(found.result);
  }
  return recovered;
}

async function recoverOrderBlock(dep, block, before, end, read, ops) {
  if (end - before > 40) throw Error("Native execution exceeds 40 operations at block " + block);
  const {mandate, offer, tx} = await nativeOrder(block);
  const prior = block - 1;
  const token = await read(mandate, "token", [], prior);
  const [supply, balance, payeeBalance, accumulators] = await Promise.all([
    read(token, "confidentialTotalSupply", [], prior),
    read(token, "confidentialBalanceOf", [mandate], prior),
    read(token, "confidentialBalanceOf", [offer.payee], prior),
    Promise.all(Array.from({length:end-before+1}, (_, i) => read(dep.executor, "accAt", [BigInt(before+i)], block))),
  ]);
  const handles = [supply, balance, payeeBalance];
  for (const op of ops.values()) {
    if (op.block < block && op.op === "input" && op.caller?.toLowerCase() === mandate.toLowerCase()) handles.push(op.result);
  }
  const recovered = reconstructOrderTransitions(dep, {block, tx, price:offer.price, before, handles, accumulators}, ops);
  await Promise.all(recovered.map(async op => {
    if (await read(dep.executor, "producedBy", [op.result], block) !== BigInt(op.seq)) {
      throw Error("Executor producedBy differs at sequence " + op.seq);
    }
  }));
  return recovered;
}

// Settlement can post long after execution. Locate each missing sequence by the executor's
// monotonic seq at historical heights, then authenticate the whole execution block atomically.
export async function watchtowerOperations(pub, dep, index, batches = index.batches) {
  const ops = new Map(index.ops.map(op => [op.seq, op]));
  const errors = new Map();
  if (dep.chainId !== 9800) return {ops, errors};
  const missing = new Map();
  for (const batch of batches) for (const {seq} of batch.leaves) {
    if (!ops.has(seq) && !missing.has(seq)) missing.set(seq, batch.block);
  }
  const read = (address, functionName, args, block) =>
    pub.readContract({address, abi:nativeAbi, functionName, args, blockNumber:BigInt(block)});
  for (const [seq, posting] of missing) {
    if (ops.has(seq) || errors.has(seq)) continue;
    let before = seq-1, end = seq;
    try {
      let low = dep.txs?.FhishExecutor?.block ?? dep.deployedAt, high = posting;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (await read(dep.executor, "seq", [], mid) < BigInt(seq)) low = mid+1;
        else high = mid;
      }
      const range = await Promise.all([low-1, low].map(block => read(dep.executor, "seq", [], block)));
      if (!(range[0] < BigInt(seq) && BigInt(seq) <= range[1])) throw Error("Sequence absent at posting: " + seq);
      [before, end] = range.map(Number);
      for (const op of await recoverOrderBlock(dep, low, before, end, read, ops)) ops.set(op.seq, op);
    } catch (error) {
      for (const s of missing.keys()) if (s > before && s <= end) errors.set(s, error.message.slice(0,200));
    }
  }
  return {ops, errors};
}

// Re-evaluate one operation against the operand digests from its posting history.
export async function replayOperation(op, digestOf, engine, coprocessorUrl, store) {
  if (op.op === "input") {
    const file = await fetchCiphertext(coprocessorUrl, op.a, store);
    return sha3hex(fs.readFileSync(file));
  }
  for (const handle of operandHandles(op)) await fetchCiphertext(coprocessorUrl, digestOf(handle), store);
  return hx((await engine.request(engineRequestFor(op, digestOf))).digest);
}

export async function scan({ network = "local", coprocessorUrl = "http://127.0.0.1:8701", challenge = false, privateKey, engine: shared, deployment, dataDir, latestFinal, inventory = false } = {}) {
  const dep = deployment ?? loadDeployment(network);
  const dir = dataDir ?? path.join(ROOT, ".data", network);
  const { pub, wallet } = clients(network, privateKey);
  const store = path.join(dir, "watchtower", "ct");
  fs.mkdirSync(store, { recursive: true });
  const engine = shared ?? new Engine({ keys: path.join(dir, "keys", "tfhe"), store, name: "watchtower-engine" });
  if (!shared) await engine.start();
  const st = abi("FhishSettlement");
  const report = { network, at: new Date().toISOString(), batches: 0, opsChecked: 0, ok: 0, reconstructedFromCalldata: 0, mismatches: [], challenges: [], unavailable: [] };
  try {
    const idx = await chainIndex(pub, dep);
    if (latestFinal !== undefined) {
      const count = await pub.readContract({address:dep.settlement,abi:st,functionName:"batchCount",blockNumber:BigInt(idx.head)});
      if (await pub.getChainId() !== dep.chainId || Number(count) !== idx.batches.length ||
          idx.batches.some((batch,i) => batch.id !== i || batch.toSeq-batch.fromSeq+1 !== batch.leaves.length ||
            merkleRoot(batch.leaves.map(l => leaf(l.seq,l.result,l.digest))) !== batch.root)) throw Error("Incomplete or inconsistent batch history");
      report.head = idx.head;
      report.observedBatches = idx.batches.length;
      if (inventory) {
        const digests = new Set(idx.batches.flatMap(b => b.leaves.map(l => l.digest)));
        report.archive = {distinctCiphertexts:digests.size,available:0,missing:[]};
        for (const digest of digests) {
          try {
            await verifyPublicObject(coprocessorUrl+"/ct/"+digest,digest);
            report.archive.available++;
          } catch (error) { report.archive.missing.push({digest,error:error.message}); }
        }
      }
    }
    const selected = latestFinal === undefined ? idx.batches : idx.batches.filter(b => b.final).slice(-latestFinal);
    if (latestFinal !== undefined) {
      if (!selected.length) throw Error("No final batches in the indexed range");
      report.selected = selected.map(b => ({id:b.id,tx:b.tx,fromSeq:b.fromSeq,toSeq:b.toSeq,leaves:b.leaves.length,root:b.root}));
    }
    const {ops, errors} = await watchtowerOperations(pub, dep, idx);
    idx.ops = [...ops.values()]; // claimFor also needs recovered operand handles and challenge proofs.
    const digestOf = (h) => claimFor(idx, h)?.digest;
    for (const b of selected) {
      if (b.status === "Invalid") continue;
      report.batches++;
      for (const l of b.leaves) {
        const op = ops.get(l.seq);
        report.opsChecked++;
        let recomputed;
        try {
          if (op?.result !== l.result) throw Error(errors.get(l.seq) ?? "Missing matching executor operation");
          if (op.nativeTx) report.reconstructedFromCalldata++;
          if (latestFinal !== undefined) await fetchCiphertext(coprocessorUrl,l.digest,store);
          recomputed = await replayOperation(op, digestOf, engine, coprocessorUrl, store);
        } catch (e) {
          report.unavailable.push({ batch: b.id, seq: l.seq, error: e.message });
          continue;
        }
        if (recomputed === l.digest) {
          report.ok++;
          continue;
        }
        const m = { batch: b.id, seq: l.seq, op: op.op, result: l.result, posted: l.digest, recomputed, status: b.status, final: b.final };
        report.mismatches.push(m);
        log("watchtower", "MISMATCH", m);
        if (challenge && b.status === "Pending" && !b.final) {
          const claim = claimFor(idx, l.result);
          const bond = await pub.readContract({ address: dep.settlement, abi: st, functionName: "challengeBond" });
          const hash = await wallet.writeContract({ address: dep.settlement, abi: st, functionName: "challenge", args: [BigInt(b.id), BigInt(l.seq), l.result, l.digest, claim.proof], value: bond, gas: 1_000_000n });
          const rc = await pub.waitForTransactionReceipt({ hash });
          report.challenges.push({ batch: b.id, seq: l.seq, tx: hash, status: rc.status });
          log("watchtower", "challenged", { batch: b.id, seq: l.seq, tx: hash, status: rc.status });
          b.status = "Challenged"; // one open challenge per batch
        }
      }
    }
  } finally {
    if (!shared) engine.stop();
  }
  return report;
}

// Check each historical object in transit without accumulating the whole archive on disk.
async function verifyPublicObject(url, digest) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url,{signal:AbortSignal.timeout(30000),redirect:"error"});
      if (!res.ok) throw Error("Archive HTTP "+res.status);
      const hash = createHash("sha3-256");
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > 1024**2) throw Error("Oversize ciphertext");
        hash.update(chunk);
      }
      if (!size || "0x"+hash.digest("hex") !== digest) throw Error("Wrong ciphertext digest");
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve,500*(attempt+1)));
    }
  }
}

// Read-only Diana entry point. An empty directory and public downloads are sufficient.
export async function publicReplay(latestFinal, inventory = false) {
  if (!Number.isSafeInteger(latestFinal) || latestFinal < 1) throw Error("Expected a positive number of final batches");
  const dep = loadDeployment("diana");
  const api = "https://fhish-api.201-18-198-162.sslip.io/replay";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"fhish-public-watch-"));
  try {
    const keys = path.join(dir,"keys/tfhe");
    fs.mkdirSync(keys,{recursive:true});
    const res = await fetch(api+"/server_key.bin",{signal:AbortSignal.timeout(300000)});
    const size = Number(res.headers.get("content-length"));
    if (!res.ok || !size || size > 192*1024**2) throw Error("Evaluation key unavailable or too large");
    const hash = createHash("sha3-256");
    let bytes = 0;
    await pipeline(res.body,async function* (chunks) {
      for await (const chunk of chunks) {
        bytes += chunk.length;
        if (bytes > size) throw Error("Oversize evaluation key");
        hash.update(chunk);
        yield chunk;
      }
    },fs.createWriteStream(path.join(keys,"server_key.bin"),{flags:"wx"}));
    if (bytes !== size || hash.digest("hex") !== dep.keySetId) throw Error("Wrong Diana evaluation key");
    const result = await scan({network:"diana",coprocessorUrl:api,deployment:dep,dataDir:dir,latestFinal,inventory});
    return {...result,archiveUrl:api,rpc:NETWORKS.diana.rpc,keySetId:dep.keySetId,evaluationKeyBytes:bytes};
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode,count,...rest] = process.argv.slice(2);
  if (mode !== "--public" || rest.some(arg => arg !== "--inventory")) throw Error("usage: watchtower.mjs --public LATEST_FINAL_BATCH_COUNT [--inventory]");
  const report = await publicReplay(Number(count),rest.includes("--inventory"));
  console.log(JSON.stringify(report,null,2));
  if (report.mismatches.length || report.unavailable.length || report.archive?.missing.length) process.exitCode = 3;
}
