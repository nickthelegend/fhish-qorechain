// MIT · Copyright (c) 2026 Nivesh Gajengi
import http from "node:http";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { db, manifest, refillHealth } from "./pool.mjs";
import { identity, tokenAbi, parseAbi, mldsa87, toHex, hexToBytes, keccak256, decodeEventLog, wrapUnits,
  maxDailyLeases, rest, evmToQor, fetchEvmWindow, nativeTx, openEvmWindowMsg, windowTx } from "./chain.mjs";
import { submitOnce } from "./transactions.mjs";
import { appHealth, publicView, queueRequest, reserveVisitor, visitorByLease } from "./apps-db.mjs";

const deployment = manifest(), origin = "https://fhish-qorechain.vercel.app";
const proxy = new Set((process.env.TRAEFIK_IPS ?? "").split(","));
const registry = parseAbi(["function bindingDigest(address,bytes32,bytes32) view returns (bytes32)", "function register(bytes,bytes32,bytes,bytes)"]);
const oracle = parseAbi(["function requestUserDecryption(bytes32) returns (uint256)"]);
const hour = 3600000, busy = new Set();
const digest = text => createHash("sha256").update(text).digest("hex");
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const lookup = lease => db.prepare("SELECT * FROM accounts WHERE lease=?").get(lease);
function reserve(lease, ip, keys) {
  if (!/^0x[0-9a-f]{3136}$/.test(keys.kem) || !/^0x[0-9a-f]{64}$/.test(keys.xkey)) fail(400,"Invalid recipient public key.");
  db.exec("BEGIN IMMEDIATE");
  try {
    const now = Date.now(), dayStart = Date.parse(new Date(now).toISOString().slice(0,10)+"T00:00:00Z");
    if (lookup(lease)) {
      const prev=lookup(lease);
      if (prev.kem!==keys.kem || prev.xkey!==keys.xkey) fail(409,"Session already bound to another recipient.");
    } else {
      if (db.prepare("SELECT count(*) AS n FROM accounts WHERE ip=? AND issued>?").get(ip,now-hour).n >= 3)
        fail(429,"Three sessions have started from this IP in the last hour. Try again later.");
      if (db.prepare("SELECT count(*) AS n FROM accounts WHERE issued>=?").get(dayStart).n >= maxDailyLeases)
        fail(429,"Today's sponsored sessions have been claimed. The UTC daily limit has been reached.");
      const free = db.prepare("SELECT address FROM accounts WHERE ready=1 AND lease IS NULL ORDER BY day,slot LIMIT 1").get();
      if (!free) fail(503,"Setup required · The funded account pool is empty.");
      db.prepare("UPDATE accounts SET lease=?,ip=?,issued=?,kem=?,xkey=? WHERE address=?").run(lease,ip,now,keys.kem,keys.xkey,free.address);
    }
    db.exec("COMMIT");
  } catch(e) { db.exec("ROLLBACK"); throw e; }
}
async function action(route, row, body) {
  const a = identity(row.signer,row.pq), me = a.account.address;
  if (route === "/session") {
    const targets = [deployment.token,deployment.sealKeys,deployment.oracle].map(a=>a.toLowerCase());
    const good = w => w.live && w.remainingBlocks > 240n && w.remainingTxs >= 3n && w.allowedTargets.length===3 && targets.every(t=>w.allowedTargets.some(address=>address.toLowerCase()===t));
    let opened = null;
    if (!db.prepare("SELECT 1 FROM transactions WHERE address=? AND action='bind'").get(me)) {
      if (!good(await fetchEvmWindow({rest,address:a.cosmos}))) {
        opened = await nativeTx(a,[openEvmWindowMsg({sender:a.cosmos,blocks:17280,maxTxs:3,maxValue:375000,allowedTargets:targets})]);
        if (!good(await fetchEvmWindow({rest,address:a.cosmos}))) throw Error("Scoped window not ready");
      }
      const binding = await a.pub.readContract({address:deployment.sealKeys,abi:registry,functionName:"bindingDigest",args:[me,keccak256(row.kem),row.xkey]});
      const sig = toHex(mldsa87.sign(a.pqc.secretKey,hexToBytes(binding)));
      await submitOnce(a,"bind",{address:deployment.sealKeys,abi:registry,functionName:"register",args:[row.kem,row.xkey,toHex(a.pqc.publicKey),sig]});
    } else {
      await submitOnce(a,"bind"); // Reconcile a response lost after signing.
    }
    // The browser shows the hybrid ML-DSA-87 window transaction that authorizes this account's EVM transactions.
    const bind = db.prepare("SELECT hash FROM transactions WHERE address=? AND action='bind'").get(me)?.hash ?? null;
    const window = opened ?? await windowTx(a.cosmos).catch(() => null);
    return {address:me, recipient:deployment.deployer, token:deployment.token, chainId:9800, wrapUnits, window, bind};
  }
  if (!db.prepare("SELECT 1 FROM transactions WHERE address=? AND action='bind'").get(me)) fail(409,"Finish opening the session first.");
  if (route === "/pay") {
    if (!/^0x[0-9a-f]{64}$/i.test(body.handle) || !/^0x(?:[0-9a-f]{2}){1,16000}$/i.test(body.proof)) fail(400,"Invalid encrypted input.");
    const receipt = await submitOnce(a,"pay",{address:deployment.token,abi:tokenAbi,functionName:"confidentialTransfer",args:[deployment.deployer,body.handle,body.proof]});
    return {hash:receipt.transactionHash};
  }
  const pay = db.prepare("SELECT hash FROM transactions WHERE address=? AND action='pay'").get(me);
  if (!pay) fail(409,"Make a payment first.");
  const rc = await a.pub.getTransactionReceipt({hash:pay.hash});
  const handle=senderHandle(rc,me);
  const read = await submitOnce(a,"read",{address:deployment.oracle,abi:oracle,functionName:"requestUserDecryption",args:[handle]});
  return {hash:read.transactionHash};
}
function senderHandle(receipt,account) {
  for (const log of receipt.logs.filter(l=>l.address.toLowerCase()===deployment.token.toLowerCase())) {
    let event;
    try {event=decodeEventLog({abi:tokenAbi,...log});} catch {continue;}
    if (event.eventName==="ConfidentialTransfer" && event.args.from.toLowerCase()===account.toLowerCase()) return event.args.fromBalance;
  }
  fail(409,"Waiting for a mined payment.");
}
// Auction and trade sessions. This process only records the visitor's request. The apps worker signs.
const sealedInput = input => input && /^0x[0-9a-f]{64}$/i.test(input.handle) && /^0x(?:[0-9a-f]{2}){1,16000}$/i.test(input.proof);
function appAction(route, lease, ip, body) {
  const [, kind, op] = route.split("/");
  if (op === "session") reserveVisitor(kind, lease, ip, body);
  const row = visitorByLease(lease);
  if (!row || Date.now()-row.issued>2*hour) fail(401,"Session expired. Start a new demo.");
  if (op === "bid") {
    if (!sealedInput(body)) fail(400,"Invalid encrypted bid.");
    queueRequest(row,"auction","ready",{handle:body.handle,proof:body.proof});
  }
  if (op === "offer") {
    if (!sealedInput(body.sell) || !sealedInput(body.ask)) fail(400,"Invalid encrypted order.");
    queueRequest(row,"trade","ready",{sell:{handle:body.sell.handle,proof:body.sell.proof},ask:{handle:body.ask.handle,proof:body.ask.proof}});
  }
  return publicView(visitorByLease(lease));
}
const appRoutes = ["/auction/session","/auction/state","/auction/bid","/trade/session","/trade/state","/trade/offer"];
// The batch poster needs the upfront gas before it can finalize the judge's result.
const paid = db.prepare(`SELECT a.*, t.hash AS paymentHash FROM accounts a JOIN transactions t
  ON t.address=a.address AND t.action='pay' WHERE a.lease IS NOT NULL AND (a.ready=1 OR
  (a.swept=0 AND EXISTS (SELECT 1 FROM transactions r WHERE r.address=a.address AND r.action='read')))`);
let recycling=false;
async function recycle() {
  if (recycling) return;
  recycling=true;
  try {
    for (const row of paid.all()) {
      if (busy.has(row.lease)) continue;
      busy.add(row.lease);
      try {
        const a=identity(row.signer,row.pq);
        const pay=await a.pub.getTransactionReceipt({hash:row.paymentHash}).catch(()=>null);
        if (pay?.status!=="success") continue;
        const read=db.prepare("SELECT hash FROM transactions WHERE address=? AND action='read'").get(row.address);
        if (read && !(await a.pub.getTransactionReceipt({hash:read.hash}).catch(()=>null))) continue;
        const balance=await a.pub.getBalance({address:row.address}) / 10n**12n;
        // Keep gas for the oracle read and a capped native transfer fee. Balance-based
        // accounting also bounds retries if the process exits immediately after broadcast.
        const maxFee=30000n;
        let reserve=maxFee;
        if (!read) {
          const gas=await a.pub.estimateContractGas({address:deployment.oracle,abi:oracle,functionName:"requestUserDecryption",args:[senderHandle(pay,row.address)],account:a.account});
          // Match submitOnce's gas cushion at the maximum supported gas price.
          reserve+=((gas*12n/10n+5000n)*150000000000n+999999999999n)/1000000000000n;
        }
        if (balance>reserve) {
          const value={fromAddress:a.cosmos,toAddress:evmToQor(deployment.coprocessorAccount),amount:[{denom:"uqor",amount:String(balance-reserve)}]};
          await nativeTx(a,[{typeUrl:"/cosmos.bank.v1beta1.MsgSend",value}],{maxFee:Number(maxFee),memo:"Fhish demo settlement reimbursement"});
        }
        db.prepare("UPDATE accounts SET ready=0, swept=? WHERE address=?").run(read ? 1 : 0,row.address);
      } finally {busy.delete(row.lease);}
    }
  } catch(e) { console.error("Settlement reimbursement deferred",e.name,(e.shortMessage ?? e.message).split("\n")[0].slice(0,160)); }
  finally {recycling=false;}
}
setInterval(recycle,15000).unref();
http.createServer(async (req,res)=>{
  res.setHeader("Cache-Control","no-store");
  const reply = (status,data) => { res.writeHead(status,{"Content-Type":"application/json"}); res.end(JSON.stringify(data)); };
  try {
    if (req.url==="/health" && req.method==="GET") return reply(200,{network:"diana",refill:refillHealth(),ready:db.prepare("SELECT count(*) AS n FROM accounts WHERE ready=1 AND lease IS NULL").get().n,apps:appHealth()});
    if (req.headers.origin!==origin) fail(403,"Unknown origin.");
    res.setHeader("Access-Control-Allow-Origin",origin);
    res.setHeader("Access-Control-Allow-Headers","authorization, content-type");
    res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
    if (req.method==="OPTIONS") return reply(204,null);
    if (req.method!=="POST" || ![...appRoutes,"/session","/pay","/read"].includes(req.url)) fail(404,"Unknown operation.");
    const peer = req.socket.remoteAddress.replace(/^::ffff:/,""), ip=req.headers["x-real-ip"];
    if (!proxy.has(peer) || !isIP(String(ip))) fail(503,"Setup required · Cannot verify the client address.");
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization??"")?.[1];
    if (!token) fail(401,"Missing session credential.");
    const lease = digest(token);
    let size=0; const chunks=[];
    const limit = req.url==="/trade/offer" ? 80000 : 40000;
    for await (const chunk of req) {size+=chunk.length; if(size>limit) fail(413,"Session payload too large.");chunks.push(chunk);}
    let body; try { body=JSON.parse(Buffer.concat(chunks)); } catch {fail(400,"Expected JSON.");}
    if (!body || typeof body!=="object" || Array.isArray(body)) fail(400,"Expected an object.");
    if (appRoutes.includes(req.url)) return reply(200,appAction(req.url,lease,digest(String(ip)),body));
    if (req.url==="/session") reserve(lease,digest(String(ip)),body);
    const row = lookup(lease);
    if (!row || Date.now()-row.issued>2*hour) fail(401,"Session expired. Start a new demo.");
    if (busy.has(lease)) fail(409,"The previous transaction is still pending. Retry shortly.");
    busy.add(lease);
    try { reply(200,await action(req.url,row,body)); }
    finally { busy.delete(lease); }
  } catch (e) {
    if (!e.status) console.error("Demo chain action failed",req.url,e.name,(e.shortMessage??e.message).split("\n")[0].slice(0,160));
    reply(e.status??503,{error:e.status?e.message:"Diana could not confirm this action. Retry this session."});
  }
}).listen(8080,"0.0.0.0");
