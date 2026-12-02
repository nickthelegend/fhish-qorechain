// Live acceptance for the sponsored Auction and Trade tabs. Each flow claims one real funded session, signed out.
//   node deploy/web/apps-session.mjs docs/proof/apps-browser-diana.json [auction|trade]
// Screenshots are taken of the same live page at 1440 and 375 px. Only public receipts are written.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { randomInt } from "node:crypto";
const { chromium } = createRequire(new URL("../../packages/dashboard/package.json", import.meta.url))("playwright");
const root = "https://fhish-qorechain.vercel.app", service = "https://fhish-demo.201-18-198-162.sslip.io";
const output = process.argv[2];
assert.ok(output, "Provide a path for the public receipt record");
const flows = process.argv[3] ? [process.argv[3]] : ["auction", "trade"];
const shots = path.join(path.dirname(output), "apps");
fs.mkdirSync(shots, { recursive: true });
const record = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : { origin: root, chainId: 9800, runs: [] };
const save = () => { fs.writeFileSync(output + ".tmp", JSON.stringify(record, null, 2) + "\n"); fs.renameSync(output + ".tmp", output); };
const browser = await chromium.launch({ executablePath: process.env.FHISH_CHROMIUM ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });

async function capture(page, flow, stage) {
  const files = [];
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "horizontal overflow at " + width + " px");
    const file = path.join(shots, `${flow}-${stage}-${width}.png`);
    await page.screenshot({ path: file, fullPage: true });
    files.push(path.relative(path.dirname(output), file));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  return files;
}

try {
  for (const flow of flows) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage(), row = { flow, browser: browser.version(), startedAt: new Date().toISOString(), screenshots: {} };
    const log = message => console.log(new Date().toISOString().slice(11, 19), flow, message);
    let last;
    page.on("response", r => {
      if (r.request().method() === "POST" && r.url().startsWith(service + "/" + flow + "/") && r.ok()) r.json().then(v => { last = v; }).catch(() => {});
    });
    try {
      await page.goto(root + "/#/" + flow, { waitUntil: "domcontentloaded" });
      assert.equal(await page.evaluate(() => Boolean(window.ethereum || window.qorex)), false);
      const heading = flow === "auction" ? "Bid without showing your price" : "Trade without showing price or size";
      const demo = page.getByRole("region", { name: heading });
      const start = demo.getByRole("button", { name: flow === "auction" ? "Start auction session" : "Start trading session" });
      await start.waitFor({ state: "visible" });
      assert.ok((await start.boundingBox()).height >= 44);
      row.screenshots.start = await capture(page, flow, "1-start");
      log("signed out, starting sponsored session");
      row.clickedAt = new Date().toISOString();
      await start.click();
      const failed = async () => { if (await demo.getByRole("alert").count()) throw Error(await demo.getByRole("alert").first().innerText()); };
      const until = async (locator, timeout) => {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
          await failed();
          if (await locator.count() && await locator.first().isVisible() && await locator.first().isEnabled().catch(() => true)) return;
          await page.waitForTimeout(3000);
        }
        throw Error("Timed out waiting for " + locator);
      };
      if (flow === "auction") {
        const amount = demo.getByLabel("Your sealed bid in QOR");
        await until(demo.getByRole("button", { name: "Encrypt & bid" }), 8 * 60000);
        row.readyAt = new Date().toISOString();
        row.bidUnits = randomInt(2000, 9000);
        await amount.fill("0." + String(row.bidUnits).padStart(6, "0"));
        row.screenshots.ready = await capture(page, flow, "2-ready");
        log("bidding " + row.bidUnits + " units");
        await demo.getByRole("button", { name: "Encrypt & bid" }).click();
      } else {
        await until(demo.getByRole("button", { name: "Encrypt & offer" }), 6 * 60000);
        row.readyAt = new Date().toISOString();
        row.sizeUnits = randomInt(1000, 9000);
        row.priceUnits = randomInt(5000000, 20000000);
        await demo.getByLabel("Size in QOR").fill("0." + String(row.sizeUnits).padStart(6, "0"));
        await demo.getByLabel("Price for the whole order in Cash").fill((row.priceUnits / 1e6).toFixed(6));
        row.screenshots.ready = await capture(page, flow, "2-ready");
        log("offering " + row.sizeUnits + " for " + row.priceUnits);
        await demo.getByRole("button", { name: "Encrypt & offer" }).click();
      }
      row.submittedAt = new Date().toISOString();
      await until(page.getByRole("region", { name: "What the chain sees" }), 5 * 60000);
      row.screenshots.submitted = await capture(page, flow, "3-sealed");
      log("encrypted input mined");
      await until(demo.locator(".demo-result"), 30 * 60000);
      await until(page.getByRole("list", { name: "Plaintext search" }), 3 * 60000);
      row.openedAt = new Date().toISOString();
      await demo.getByText("Transaction evidence").click();
      row.result = await demo.locator(".demo-result").innerText();
      row.scan = await page.getByRole("list", { name: "Plaintext search" }).innerText();
      row.evidence = await demo.locator("details").innerText();
      row.screenshots.opened = await capture(page, flow, "4-opened");
      row.view = last;
      log("opened in the browser: " + row.result.replace(/\s+/g, " "));
      record.runs.push(row);
      save();
    } catch (e) {
      row.error = e.message;
      row.view = last;
      await page.screenshot({ path: path.join(shots, `${flow}-error.png`), fullPage: true }).catch(() => {});
      record.runs.push(row);
      save();
      throw e;
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
