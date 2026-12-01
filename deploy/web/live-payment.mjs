// Signed Diana acceptance test. The page receives an EIP-1193 provider. Signing and Bob’s opening keys stay in the local wallet process.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { abi, clients, getLogsChunked, loadDeployment, readSecret } from "../../packages/node/src/lib.mjs";
import { openDelivery } from "../../packages/node/src/client.mjs";
const requireNode = createRequire(new URL("../../packages/node/package.json", import.meta.url));
const { decodeFunctionData, decodeEventLog, keccak256 } = requireNode("viem");
const { sealKeysFromSeed } = requireNode("@qorechain/qoreseal");
const { chromium } = createRequire(new URL("../../packages/dashboard/package.json",import.meta.url))("playwright");
const origin = "https://fhish-qorechain.vercel.app", gateway = origin + "/api/fhish";
const dep = loadDeployment("diana"), keys = accountKeys("diana");
const alice = clients("diana",keys.alice), bob = clients("diana",keys.bob), { pub } = bob;
const file = process.argv[2];
assert.ok(file,"Provide an evidence/checkpoint path");
const proofEvidence = process.argv.includes("--proof-evidence");
const record = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {origin, chainId:9800, token:dep.token,runs:[]};
assert.equal(record.token,dep.token);
const save = () => {fs.writeFileSync(file+".tmp",JSON.stringify(record,null,2)+"\n");fs.renameSync(file+".tmp",file);};
const token = abi("ConfidentialQOR"), oracle = abi("FhishDecryptionOracle");
const hashes = dep.txs.FhishCommittee.constructorArguments[0];
const recipientKeys = sealKeysFromSeed(Buffer.from(readSecret(".data/diana/keys/accounts/user_bob.kem.seed"),"hex"));
const nodeUrls = [0,1,2].map(i=>gateway+"/node"+i);
const readBalance = blockNumber => pub.readContract({address:dep.token,abi:token,functionName:"balanceOf",args:[bob.account.address],blockNumber});
async function opened(handle,tx) {
  return openDelivery({network:"diana",wallet:bob.wallet,dep,handle,sealKeys:recipientKeys,nodeUrls,committeeKeyHashes:hashes,receipt:await pub.getTransactionReceipt({hash:tx})});
}
async function recipientRequest(handle) {
  const call = {address:dep.oracle,abi:oracle,functionName:"requestUserDecryption",args:[handle]};
  return bob.wallet.writeContract({...call,gas:(await pub.estimateContractGas({...call,account:bob.account}))*12n/10n+5000n});
}
async function previousValue(handle) {
  if (BigInt(handle) === 0n) return 0n;
  const logs = await getLogsChunked(pub,{address:dep.oracle,event:oracle.find(e=>e.name==="UserDecryptionRequested"),args:{handle,user:bob.account.address},fromBlock:BigInt(dep.deployedAt)});
  const tx = logs.at(-1)?.transactionHash ?? await recipientRequest(handle);
  await pub.waitForTransactionReceipt({hash:tx});
  return (await opened(handle,tx)).value;
}
async function finalClaim(handle) {
  const until = Date.now()+600000;
  while(Date.now()<until) {
    const resp = await fetch(gateway+"/handle/"+handle);
    const claim = resp.ok && await resp.json();
    if (claim?.postedDigest && await pub.readContract({address:dep.settlement,abi:abi("FhishSettlement"),functionName:"isFinal",args:[BigInt(claim.batchId)]})) {
      assert.ok(await pub.readContract({address:dep.settlement,abi:abi("FhishSettlement"),functionName:"verifyResult",args:[BigInt(claim.batchId),BigInt(claim.seq),handle,claim.postedDigest,claim.proof]}));
      return claim;
    }
    await wait(3000);
  }
  throw Error("Timed out waiting for settlement finality");
}

assert.equal(await pub.getChainId(),9800);
if (proofEvidence) {
  const status = await fetch(gateway+"/status").then(r=>r.json());
  assert.equal(dep.inputProofScheme,"fhish-tfhe-zkv2-1");
  for (const field of ["executor","inputProofScheme","inputKeyHash","inputCrsHash"]) assert.equal(status[field],dep[field]);
}
const browser = await chromium.launch({executablePath:process.env.FHISH_CHROMIUM ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
try {
  for (const width of proofEvidence ? [375] : [375,1440]) {
    let row = record.runs.find(r=>r.width===width);
    if (row?.recipientDeltaVerified) continue;
    if (!row) { row={width};record.runs.push(row); }
    if (!row.paymentTx) {
      const page = await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
      page.setDefaultTimeout(90000);
      let attestation;
      page.on("response",async response=>{
        if (proofEvidence && response.url()===gateway+"/keys/crs" && response.ok()) {
          row.browserCrsHash=keccak256(await response.body());
        }
        if (response.url()===gateway+"/input" && response.status()===200) {
          const input=response.request().postDataJSON();
          if (input.user.toLowerCase()!==alice.account.address.toLowerCase() || input.app.toLowerCase()!==dep.token || input.ty!==5) return;
          if (!/^0x[0-9a-f]+$/i.test(input.list)) return;
          row.compactCiphertextBytes=(input.list.length-2)/2;
          if (proofEvidence) {
            const list=Buffer.from(input.list.slice(2),"hex");
            row.provenListHash=keccak256(list);
            fs.writeFileSync(file+".proven.bin",list);
          }
          attestation=await response.json();
        }
      });
      await page.exposeBinding("requestFromWallet",async ({frame},request)=>{
        assert.equal(frame,page.mainFrame());
        assert.equal(new URL(frame.url()).origin,origin);
        if (["eth_requestAccounts","eth_accounts"].includes(request.method)) return [alice.account.address];
        if (request.method==="eth_chainId") return "0x2648";
        if (request.method==="wallet_getCapabilities") return {};
        assert.equal(request.method,"eth_sendTransaction");
        const [tx]=request.params;
        assert.equal(tx.from.toLowerCase(),alice.account.address.toLowerCase());
        assert.equal(tx.to.toLowerCase(),dep.token);
        assert.equal(BigInt(tx.value??"0"),0n);
        const {functionName,args}=decodeFunctionData({abi:token,data:tx.data});
        assert.equal(functionName,"confidentialTransfer");
        assert.equal(args[0].toLowerCase(),bob.account.address.toLowerCase());
        if (proofEvidence) {
          assert.equal(row.browserCrsHash,dep.inputCrsHash);
          assert.ok(row.provenListHash);
        }
        assert.ok(attestation && args[1]===attestation.handle && args[2]===attestation.proof && !row.paymentTx,"Unexpected transfer or duplicate submission");
        const gasPrice = await pub.getGasPrice();
        assert.ok(gasPrice<=150000000000n);
        const gas = (await pub.estimateGas({account:alice.account,to:dep.token,data:tx.data,gasPrice}))*12n/10n+5000n;
        assert.ok(gas<3000000n);
        const signed = await alice.wallet.signTransaction({to:dep.token,data:tx.data,gas,gasPrice,type:"legacy",nonce:await pub.getTransactionCount({address:alice.account.address,blockTag:"pending"})});
        row.paymentTx=keccak256(signed);row.inputHandle=attestation.handle;row.inputDigest=attestation.ctDigest;save();
        assert.equal(await alice.wallet.sendRawTransaction({serializedTransaction:signed}),row.paymentTx);
        return row.paymentTx;
      });
      await page.addInitScript(()=>{window.ethereum={request:request=>window.requestFromWallet(request)};});
      await page.goto(origin+"/#/pay",{waitUntil:"domcontentloaded"});
      await page.getByRole("button",{name:"Connect wallet"}).click();
      await page.getByLabel("Recipient").fill(bob.account.address);
      await page.getByLabel("QOR to send").fill("0.000001");
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.getByRole("button",{name:"Encrypt & send"}).click();
      const feedback = page.locator(".steps li").filter({hasText:/pqcVerify accepted · block/});
      await page.waitForFunction(()=>document.body.innerText.includes("pqcVerify accepted · block") || document.querySelector(".steps .fail"),undefined,{timeout:120000});
      if (!await feedback.count()) throw Error("Pay form: " + (await page.locator(".steps .fail").allTextContents()).join(" ").slice(0,300));
      row.browserReceipt=true;save();await page.close();
    }
    const receipt=await pub.waitForTransactionReceipt({hash:row.paymentTx,timeout:60000});
    assert.equal(receipt.status,"success");
    const transfer=receipt.logs.filter(l=>l.address.toLowerCase()===dep.token).map(l=>{try{return decodeEventLog({abi:token,...l});}catch{return null;}}).find(e=>e?.eventName==="ConfidentialTransfer");
    assert.equal(transfer.args.to,bob.account.address);
    assert.equal(transfer.args.from,alice.account.address);
    const ops=receipt.logs.filter(l=>l.address.toLowerCase()===dep.executor.toLowerCase()).map(l=>{
      try{return decodeEventLog({abi:abi("FhishExecutor"),...l});}catch{return null;}
    }).filter(e=>e?.eventName==="FheOp");
    assert.ok(ops.some(e=>Number(e.args.op)===7 && e.args.a===row.inputDigest && e.args.c===row.inputHandle));
    const handle=transfer.args.toBalance;
    assert.equal(await readBalance(receipt.blockNumber),handle);
    row.block=Number(receipt.blockNumber);row.outputHandle=handle;save();
    const claim=await finalClaim(handle);
    row.batch=claim.batchId;row.resultDigest=claim.postedDigest;row.merkleProofVerified=true;save();
    const previous=await previousValue(await readBalance(receipt.blockNumber-1n));
    row.privateReadTx ??= await recipientRequest(handle);save();
    const readReceipt=await pub.waitForTransactionReceipt({hash:row.privateReadTx});
    assert.equal(readReceipt.status,"success");
    const delivered=await opened(handle,row.privateReadTx);
    assert.equal(delivered.digest,row.resultDigest);
    assert.ok(delivered.value === previous + 1n,
      "The settled payment did not increase the recipient’s balance by one micro-QOR. Check the sender’s wrapped balance.");
    row.verifiedNodes=delivered.nodes;row.recipientDeltaVerified=true;row.finishedAt=new Date().toISOString();save();
    console.log(width,"verified",row.paymentTx,"batch",row.batch,"nodes",delivered.nodes);
  }
} finally {await browser.close();}
