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
import { Engine, ROOT, NETWORKS, abi, leaf, merkleRoot, chainIndex, claimFor, clients, engineRequestFor, fetchCiphertext, hx, loadDeployment, log, operandHandles, sha3hex } from "./lib.mjs";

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
  const report = { network, at: new Date().toISOString(), batches: 0, opsChecked: 0, ok: 0, mismatches: [], challenges: [], unavailable: [] };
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
    const digestOf = (h) => claimFor(idx, h)?.digest;
    for (const b of selected) {
      if (b.status === "Invalid") continue;
      report.batches++;
      for (const l of b.leaves) {
        const op = idx.ops.find((o) => o.seq === l.seq);
        report.opsChecked++;
        let recomputed;
        try {
          if (latestFinal !== undefined) {
            if (op?.result !== l.result) throw Error("Missing matching executor event");
            await fetchCiphertext(coprocessorUrl,l.digest,store);
          }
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
