// Measure the deployed engine protocol using only Diana's public evaluation material.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Engine, engineBinary, ROOT } from "../../packages/node/src/lib.mjs";

const keys = path.resolve(process.argv[2] ?? path.join(ROOT, ".data/diana/keys/tfhe"));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-latency-"));
const engine = new Engine({keys, store: dir});
const binary = engineBinary();
const result = {
  measuredAt: new Date().toISOString(), cpu: os.cpus()[0].model, arch: os.arch(), osRelease: os.release(),
  threads: process.env.RAYON_NUM_THREADS ?? "auto", engineSha256: createHash("sha256").update(fs.readFileSync(binary)).digest("hex"),
  keySetId: JSON.parse(fs.readFileSync(path.join(keys,"key_set.json"))).key_set_id,
  bytes: {}, scalar: "7", samplesMs: {}
};
try {
  await engine.start();
  for (const f of ["server_key.bin","public_key.bin"]) result.bytes[f] = fs.statSync(path.join(keys,f)).size;
  const input = async value => {
    const list = execFileSync(binary, ["encrypt","--keys",keys,"--ty","5","--value",value], {encoding:"utf8"}).trim();
    const ct = await engine.request({cmd:"input",ty:5,list});
    result.bytes.compactUint64 = list.length / 2;
    result.bytes.expandedUint64 = ct.bytes;
    return ct.digest;
  };
  const a = await input("18446744073709551553"), b = await input("9223372036854775811");
  const cond = await engine.request({cmd:"op",op:"le",a,b});
  result.bytes.expandedBool = cond.bytes;
  const ops = [{op:"add",a,b}, {op:"sub",a,b}, {op:"le",a,b}, {op:"select",a:cond.digest,b:a,c:b},
    {op:"max",a,b}, {op:"mulscalar",a,scalar:result.scalar}];
  for (let round = 0; round <= 7; round++) {
    for (const operation of ops) {
      const {ms} = await engine.request({cmd:"op",...operation});
      if (round) (result.samplesMs[operation.op] ??= []).push(ms);
    }
  }
  console.log(JSON.stringify(result,null,2));
} finally {
  engine.stop();
  fs.rmSync(dir, {recursive:true,force:true});
}
