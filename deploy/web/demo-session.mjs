// Live acceptance. Each viewport claims one real funded session. Persist only public receipts.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { randomInt } from "node:crypto";
const { chromium }=createRequire(new URL("../../packages/dashboard/package.json",import.meta.url))("playwright");
const root="https://fhish-qorechain.vercel.app", service="https://fhish-demo.201-18-198-162.sslip.io";
const output=process.argv[2];
assert.ok(output,"Provide a path for the public receipt record");
const widths=process.argv[3] ? [Number(process.argv[3])] : [375,1440];
assert.ok(widths.every(width=>[375,1440].includes(width)),"Choose 375 or 1440 pixels");
const record=fs.existsSync(output)?JSON.parse(fs.readFileSync(output)):{origin:root,chainId:9800,runs:[]};
const browser=await chromium.launch({executablePath:process.env.FHISH_CHROMIUM??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
try {
  for (const width of widths) {
    if (record.runs.some(r=>r.width===width && r.openingVerified)) continue;
    const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});
    try {
      const page=await context.newPage(), row={width,browser:browser.version()};
      let receipt, read;
      const jobs=[];
      let publicClaim;
      const progress = message => console.log(width+" px · "+message);
      const publicHandle = new RegExp("^"+root.replaceAll(".","\\.")+"/api/fhish/handle/(0x[0-9a-f]{64})$","i");
      page.on("response",r=>{
        const url=r.url();
        const match=publicHandle.exec(url);
        if (match && r.ok()) jobs.push(r.json().then(c=>{
          if (c.postedDigest) publicClaim={handle:match[1],digest:c.postedDigest,batch:Number(c.batchId)};
        }));
        if (r.request().method()!=="POST" || !r.ok()) return;
        if (url===service+"/session") jobs.push(r.json().then(s=>{row.account=s.address;progress("Diana account bound");}));
        if (url===root+"/api/fhish/input") jobs.push(r.json().then(input=>{row.inputDigest=input.ctDigest;row.inputHandle=input.handle;progress("encrypted input attested");}));
        if (url===service+"/pay") jobs.push(r.json().then(v=>{receipt=v.hash;progress("payment mined");}));
        if (url===service+"/read") jobs.push(r.json().then(v=>{read=v.hash;progress("private read mined");}));
      });
      await page.goto(root+"/#/pay",{waitUntil:"domcontentloaded"});
      const demo=page.getByRole("region",{name:"Try it without a wallet"});
      assert.equal(await page.evaluate(()=>Boolean(window.ethereum||window.qorex)),false);
      await page.getByRole("button",{name:"Connect QoreX"}).waitFor({state:"visible"});
      const start=demo.getByRole("button",{name:"Start demo session"});
      assert.ok((await start.boundingBox()).height>=44);
      progress("signed out, starting sponsored account");
      await start.click();
      const amount=demo.getByLabel("Amount to send in QOR");
      // Wait for either state so a service failure identifies the actual reason.
      const complete=async (success,timeout) => {
        await success.or(demo.getByRole("alert")).first().waitFor({timeout});
        if (await demo.getByRole("alert").count()) throw Error(await demo.getByRole("alert").innerText());
      };
      try {
        await complete(amount,100000);
      } catch (error) {
        if (!/Retry this session|Failed to fetch|timed out/i.test(error.message)) throw error;
        await start.click(); // The same browser capability and seal keys bind the original account.
        await complete(amount,100000);
      }
      const units=randomInt(1,9999);
      await amount.fill("0."+String(units).padStart(6,"0"));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await demo.getByRole("button",{name:"Encrypt & send"}).click();
      for (let attempt=1; ; attempt++) {
        try { await complete(demo.locator(".demo-result"),620000); break; }
        catch (error) {
          if (attempt>=3 || !/Retry this session|Failed to fetch|timed out|still pending|node|quorum|threshold|receipt|temporarily unavailable/i.test(error.message)) throw error;
          progress("retrying the same session");
          await page.waitForTimeout(6000);
          await demo.getByRole("button",{name:/Resume payment|Encrypt & send/}).click();
        }
      }
      const expected=String(10000-units).padStart(6,"0").replace(/0+$/,"");
      assert.equal(await demo.locator(".demo-result strong").innerText(),"0."+expected+" QOR");
      const text=await demo.innerText();
      assert.ok(text.includes("Encrypted in this browser"));
      row.batch=Number(/Batch (\d+) · final Merkle proof verified/.exec(text)[1]);
      row.verifiedNodes=/Opened in this tab with nodes ([0-2, ]+)/.exec(text)[1].trim().split(", ").map(Number);
      assert.ok(new Set(row.verifiedNodes).size>=2);
      await Promise.all(jobs);
      assert.equal(publicClaim?.batch,row.batch);
      row.resultHandle=publicClaim.handle;row.resultDigest=publicClaim.digest;
      for (const h of [receipt,read,row.inputDigest,row.inputHandle,row.resultHandle,row.resultDigest]) assert.match(h,/^0x[0-9a-f]{64}$/i);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      Object.assign(row,{paymentTx:receipt,privateReadTx:read,openingVerified:true,checkedAt:new Date().toISOString()});
      record.runs.push(row);
      fs.writeFileSync(output+".tmp",JSON.stringify(record,null,2)+"\n");fs.renameSync(output+".tmp",output);
      console.log(width,"px, batch",row.batch,"verified",receipt);
    } finally {await context.close();}
  }
} finally {await browser.close();}
