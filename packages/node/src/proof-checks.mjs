// A single, bounded public proof checker. Its key is independent of the on-chain input attestor.
import fs from "node:fs";
import http from "node:http";
import {DatabaseSync} from "node:sqlite";
import {keccak256,toHex} from "viem";
import {mldsaKeys, readSecret, signDigest, readJsonBody, send} from "./lib.mjs";
import {inputProofDomain, inputProofScheme} from "./shared.mjs";
import {genesis, sha256, recordDigest, verifyRecord, checkPins, checkProof} from "./proof-log.mjs";

const dep = JSON.parse(fs.readFileSync("/public/diana.json"));
const dir = "/public/keys";
if (dep.inputProofScheme !== inputProofScheme) throw Error("Unsupported input scheme in manifest");
checkPins(dir, dep);
const binary = "/usr/local/bin/fhish-input-verifier";
const keys = mldsaKeys(readSecret("/run/secrets/log.seed"));
const publicKey = toHex(keys.publicKey);
const publicKeyHash = keccak256(publicKey);
const db = new DatabaseSync("/journal/checks.sqlite");
db.exec(`
  PRAGMA synchronous=FULL;
  PRAGMA max_page_count=32768;
  CREATE TABLE IF NOT EXISTS objects (hash TEXT PRIMARY KEY, bytes BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY, json TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS immutable_records BEFORE UPDATE ON records BEGIN SELECT RAISE(ABORT,'immutable record'); END;
  CREATE TRIGGER IF NOT EXISTS retain_records BEFORE DELETE ON records BEGIN SELECT RAISE(ABORT,'retained record'); END;
`);
const last = db.prepare("SELECT id,json FROM records ORDER BY id DESC LIMIT 1");
const record = db.prepare("SELECT json FROM records WHERE id=?");
const blob = db.prepare("SELECT bytes FROM objects WHERE hash=?");
const addBlob = db.prepare("INSERT OR IGNORE INTO objects(hash,bytes) VALUES(?,?)");
const addRecord = db.prepare("INSERT INTO records(id,json) VALUES(?,?)");
const head = () => {
  const item = last.get();
  return {sequence:item?.id ?? 0, digest:item ? JSON.parse(item.json).digest : genesis};
};
const previous = head();
if (previous.sequence) {
  const row = JSON.parse(record.get(previous.sequence).json);
  const parent = previous.sequence === 1 ? genesis : JSON.parse(record.get(previous.sequence-1).json).digest;
  verifyRecord(row,parent,previous.sequence,dep,publicKey);
}
function append(bytes, user, app, ty) {
  const row = {checkedAt:new Date().toISOString(), chainId:dep.chainId, executor:dep.executor, scheme:dep.inputProofScheme,
    keyHash:dep.inputKeyHash, crsHash:dep.inputCrsHash, user:user.toLowerCase(), app:app.toLowerCase(), ty, proofSha256:sha256(bytes)};
  row.metadata = inputProofDomain(row);
  const file = "/tmp/proof.bin";
  fs.writeFileSync(file,bytes,{flag:"wx"});
  try { row.verdict = checkProof(binary,dir,file,ty,row.metadata); }
  finally { fs.unlinkSync(file); }
  db.exec("BEGIN IMMEDIATE");
  try {
    const tail = head();
    Object.assign(row,{sequence:tail.sequence+1,previous:tail.digest});
    row.digest = recordDigest(row);
    row.signature = signDigest(keys.secretKey,row.digest);
    addBlob.run(row.proofSha256,bytes);
    addRecord.run(row.sequence,JSON.stringify(row));
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
  return row;
}
const address = /^0x[0-9a-fA-F]{40}$/;
http.createServer(async (req,res) => {
  try {
    if (req.method === "GET" && req.url === "/proof-checks") return send(res,200,{...head(),publicKey,publicKeyHash});
    const entry = /^\/proof-checks\/([1-9]\d{0,9})$/.exec(req.url);
    if (req.method === "GET" && entry) {
      const item = record.get(Number(entry[1]));
      return send(res,item ? 200 : 404,item ? JSON.parse(item.json) : {error:"Unknown record"});
    }
    const object = /^\/proof-blobs\/(0x[0-9a-f]{64})$/.exec(req.url);
    if (req.method === "GET" && object) {
      const item = blob.get(object[1]);
      if (!item) return send(res,404,{error:"Unknown proof"});
      res.writeHead(200,{"content-type":"application/octet-stream","x-content-type-options":"nosniff"});
      return res.end(item.bytes);
    }
    if (req.method !== "POST" || req.url !== "/input") return send(res,404,{error:"Unknown route"});
    const body = await readJsonBody(req,1024*1024);
    if (body?.scheme !== inputProofScheme) return send(res,400,{error:"Expected input proof scheme " + inputProofScheme});
    if (!address.test(body?.user) || !address.test(body?.app) || ![0,5].includes(body.ty) ||
        typeof body.list !== "string" || body.list.length > 131074 || !/^0x(?:[0-9a-fA-F]{2})+$/.test(body.list)) {
      return send(res,400,{error:"Expected a hex proof (up to 64 KiB), user, app and supported type"});
    }
    const row = append(Buffer.from(body.list.slice(2),"hex"),body.user,body.app,body.ty);
    if (row.verdict === "rejected") return send(res,400,{error:"Input verification failed",proofCheck:row.sequence});
    const upstream = await fetch("http://coprocessor:8701/input",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({scheme:inputProofScheme,ty:body.ty,user:body.user,app:body.app,list:body.list}),signal:AbortSignal.timeout(30000)});
    return send(res,upstream.status,{...await upstream.json(),scheme:row.scheme,proofCheck:row.sequence});
  } catch (error) {
    return send(res,error.statusCode ?? 503,{error:"Proof check or attestation unavailable"});
  }
}).listen(8720,"0.0.0.0");
