// Live check of the "Signing in the background" stage. Each flow claims one real sponsored session, signed out,
// at 1440 px, and waits until the stage shows every step done with real hashes and pqcVerify results.
//   node deploy/web/signing-stage.mjs docs/proof/signing-stage-diana.json pay|auction|trade
// Only public receipts and screenshots are written.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { randomInt } from "node:crypto";
const { chromium } = createRequire(new URL("../../packages/dashboard/package.json", import.meta.url))("playwright");
const root = "https://fhish-qorechain.vercel.app";
const [output, flow] = process.argv.slice(2);
assert.ok(output && ["pay", "auction", "trade"].includes(flow), "Usage: signing-stage.mjs <record.json> pay|auction|trade");
const shots = path.join(path.dirname(output), "apps");
fs.mkdirSync(shots, { recursive: true });
const heading = { pay: "Try it without a wallet", auction: "Bid without showing your price", trade: "Trade without showing price or size" }[flow];
const startLabel = { pay: "Start demo session", auction: "Start auction session", trade: "Start trading session" }[flow];
const finalStep = flow === "pay" ? "Committee shares sealed to this tab" : "Committee shares sealed to this tab";
const log = message => console.log(new Date().toISOString().slice(11, 19), flow, message);
const browser = await chromium.launch({ executablePath: process.env.FHISH_CHROMIUM ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const row = { flow, width: 1440, browser: browser.version(), startedAt: new Date().toISOString(), screenshots: [] };
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await page.goto(root + "/#/" + flow, { waitUntil: "domcontentloaded" });
  assert.equal(await page.evaluate(() => Boolean(window.ethereum || window.qorex)), false, "expected a signed-out browser");
  const demo = page.getByRole("region", { name: heading });
  const stage = demo.locator(".signing");
  const failed = async () => { if (await demo.getByRole("alert").count()) throw Error(await demo.getByRole("alert").first().innerText()); };
  const shot = async name => {
    await stage.scrollIntoViewIfNeeded();
    const file = path.join(shots, `signing-${flow}-${name}-1440.png`);
    await page.screenshot({ path: file });
    row.screenshots.push(path.relative(path.dirname(output), file));
  };
  let midShot = false;
  const until = async (ready, timeout) => {
    for (const end = Date.now() + timeout; Date.now() < end; await page.waitForTimeout(1500)) {
      await failed();
      if (!midShot && await stage.locator("li.active").count() && await stage.locator("li.done").count() >= 4) {
        midShot = true; await shot("1-in-flight"); log("captured an in-flight step");
      }
      if (await ready()) return;
    }
    throw Error("Timed out");
  };
  await demo.getByRole("button", { name: startLabel }).click();
  log("signed out, session requested");
  if (flow === "pay") {
    const amount = demo.getByLabel("Amount to send in QOR");
    await until(() => amount.isVisible(), 120000);
    row.units = randomInt(1000, 9000);
    await amount.fill("0." + String(row.units).padStart(6, "0"));
    await demo.getByRole("button", { name: "Encrypt & send" }).click();
  } else if (flow === "auction") {
    await until(() => demo.getByRole("button", { name: "Encrypt & bid" }).isEnabled().catch(() => false), 10 * 60000);
    row.units = randomInt(2000, 9000);
    await demo.getByLabel("Your sealed bid in QOR").fill("0." + String(row.units).padStart(6, "0"));
    await demo.getByRole("button", { name: "Encrypt & bid" }).click();
  } else {
    await until(() => demo.getByRole("button", { name: "Encrypt & offer" }).isEnabled().catch(() => false), 10 * 60000);
    row.units = randomInt(1000, 9000);
    await demo.getByLabel("Size in QOR").fill("0." + String(row.units).padStart(6, "0"));
    await demo.getByLabel("Price for the whole order in Cash").fill((randomInt(5000000, 20000000) / 1e6).toFixed(6));
    await demo.getByRole("button", { name: "Encrypt & offer" }).click();
  }
  log("encrypted input submitted");
  const finished = async () => {
    const done = stage.locator("li.done", { hasText: finalStep });
    return await done.count() > 0 && await stage.locator("li.active").count() === 0 && await demo.locator(".demo-result").count() > 0;
  };
  await until(finished, 35 * 60000);
  await page.waitForTimeout(800);
  row.finishedAt = new Date().toISOString();
  row.steps = await stage.locator("li").evaluateAll(items => items.map(li => ({ status: li.className, text: li.innerText,
    links: [...li.querySelectorAll("a")].map(a => a.href) })));
  row.windowLine = await stage.locator(".window-proof").innerText();
  row.windowTx = new URL(await stage.locator(".window-proof a").getAttribute("href")).pathname.split("/").pop();
  row.result = await demo.locator(".demo-result").innerText();
  assert.ok(row.steps.every(s => s.status === "done"), "every step done");
  assert.ok(row.steps.some(s => /pqcVerify true/.test(s.text) && /batch \d+/.test(s.text)), "batch signature checked");
  assert.ok(row.steps.some(s => /ML-DSA-87 4,627 B \+ secp256k1/.test(s.text)), "hybrid window read back");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
  await shot("2-done");
  const full = path.join(shots, `signing-${flow}-3-page-1440.png`);
  await page.screenshot({ path: full, fullPage: true });
  row.screenshots.push(path.relative(path.dirname(output), full));
  // The same finished session at phone width.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(600);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow at 375 px");
  const phone = path.join(shots, `signing-${flow}-4-page-375.png`);
  await page.screenshot({ path: phone, fullPage: true });
  row.screenshots.push(path.relative(path.dirname(output), phone));
  log("done: " + row.result.replace(/\s+/g, " "));
} catch (e) {
  row.error = e.message;
  throw e;
} finally {
  const record = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : { origin: root, chainId: 9800, runs: [] };
  record.runs.push(row);
  fs.writeFileSync(output, JSON.stringify(record, null, 2) + "\n");
  await browser.close();
}
