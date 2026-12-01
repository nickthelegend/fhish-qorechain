// Runs against the public deployment using the dashboard's installed Playwright and system Chrome.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../packages/dashboard/package.json", import.meta.url));
const { chromium } = require("playwright");
const origin = "https://fhish-qorechain.vercel.app";
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({ executablePath: process.env.FHISH_CHROMIUM || (fs.existsSync(chrome) ? chrome : undefined), headless: true });
const overflow = [];
async function checkWidth(page) {
  // Script-free pages can reach DOMContentLoaded before their render-blocking styles arrive.
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  const bounds = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
  if (bounds.content > bounds.viewport) overflow.push({ page: page.url(), ...bounds });
}
try {
  for (const width of [375, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/payment/", { waitUntil: "domcontentloaded" });
    const check = page.getByRole("button", { name: "Check receipts on Diana" });
    if (width === 375) {
      const rpc = "https://evm-testnet.qore.host/**";
      await page.route(rpc, route => route.abort("internetdisconnected"));
      await check.click();
      await page.getByRole("status").filter({hasText: "Diana receipts are unavailable"}).waitFor();
      assert.equal(await page.locator("#results").isVisible(), false);
      await page.unroute(rpc);
    }
    await check.click();
    await page.getByRole("status").filter({ hasText: "Receipts verified on Diana" }).waitFor();
    assert.equal(await page.locator("#amount").innerText(), "1 QOR");
    assert.equal(await page.locator("#signers").innerText(), "Node 0 and Node 1");
    assert.match(await page.locator("#replay").innerText(), /Signed input accepted at block/);
    assert.equal(await page.locator("#seq").innerText(), "26");
    assert.match(await page.locator("#digest").innerText(), /^0x[0-9a-f]{64}$/);
    await checkWidth(page);
    console.log(width, await page.getByRole("status").innerText());
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    const verdict = page.getByRole("region", { name: "Live encrypted credit decision" }).getByRole("status");
    await verdict.filter({hasText: /Approved|Declined/}).waitFor();
    const first = await verdict.innerText();
    await page.getByRole("button", {name: "Inspect next application"}).click();
    await verdict.filter({hasText: first === "Approved" ? "Declined" : "Approved"}).waitFor();
    await checkWidth(page);
    await page.goto(origin + "/docs/#quickstart", { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", {level:1, name:"Quickstart", exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname, "/docs/quickstart/");
    await page.getByRole("tab", {name:"pnpm", exact:true}).click();
    assert.match(await page.locator(".install pre").innerText(), /^pnpm add/);
    await checkWidth(page);
    console.log(width, "Docs:", await page.locator("h1").first().innerText());
    await page.goto(origin + "/docs/#use-case-token", { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", {level:1, name:"Fhish Confidential Token"}).waitFor();
    await checkWidth(page);
    await page.goto(origin + "/proof", {waitUntil:"domcontentloaded"});
    await page.getByRole("heading", {level:1, name:"Diana proof index"}).waitFor();
    await checkWidth(page);
    if (width === 1440) {
      await page.goto(origin + "/#/verify", { waitUntil: "domcontentloaded" });
      const options = page.locator('#batch-result optgroup[label$=" · final"] option');
      await options.first().waitFor({ state: "attached" });
      await page.locator("#batch-result").selectOption(await options.first().getAttribute("value"));
      await page.getByRole("button", { name: "Verify", exact: true }).click();
      await page.getByText(/settlement\.verifyResult → true/).waitFor();
      console.log("Live contract inclusion proof passed");
      const evidenceResponse = await page.request.get(origin + "/proof/hosted-payments-capped.json");
      assert.equal(evidenceResponse.status(), 200);
      const evidence = await evidenceResponse.json();
      const contract = JSON.parse(fs.readFileSync(new URL("../../deployments/diana.json", import.meta.url)));
      assert.equal(evidence.token, contract.token);
      assert.deepEqual(evidence.runs.map(run => run.width), [375, 1440]);
      for (const run of evidence.runs) {
        assert.ok(run.browserReceipt && run.merkleProofVerified && run.recipientDeltaVerified);
        assert.deepEqual(run.verifiedNodes, [0, 1, 2]);
      }
      for (const role of ["", "/node0", "/node1", "/node2"]) {
        const health = await page.request.get(origin + "/api/fhish" + role + "/status");
        assert.equal(health.status(), 200);
        assert.equal((await health.json()).network, "diana");
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.deepEqual(overflow, [], "Hosted pages must fit the viewport");
} finally {
  await browser.close();
}
