// Presentation mode reads Diana and exercises the documentation. The full Docker
// scenario also sends transactions and advances the local demo chain.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const shots = new URL("../../../docs/shots/", import.meta.url);
const origin = process.env.FHISH_PREVIEW_ORIGIN || "http://localhost:5190";
const browser = await chromium.launch({ executablePath: process.env.FHISH_CHROMIUM || undefined });
try {
  await fs.mkdir(shots, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(30000);
  const button = name => page.getByRole("button", { name, exact: true });
  const route = view => page.goto(`${origin}/#/${view}`);
  async function capture(name) {
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(img => { img.loading = "eager"; return img.decode(); }));
        window.scrollTo(0, 0);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}px`);
      for (const stage of await page.locator(".object-stage").all()) {
        assert.ok(await stage.evaluate(el => {
          const box = el.getBoundingClientRect();
          const img = el.querySelector("img").getBoundingClientRect();
          return img.top >= box.top && img.bottom <= box.bottom;
        }), `Step illustration clipped at ${width}px`);
      }
      await page.screenshot({ path: fileURLToPath(new URL(`${name}-${width}.jpg`, shots)), quality: 88, fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    console.log(`Captured ${name} at 375 and 1440 px`);
  }

  // The devchain mines on demand. Wait for the newly submitted operations to
  // be batched, then use the same finality control a judge sees.
  async function settleAndReveal(expected) {
    const reveal = button("Reveal to me");
    await reveal.waitFor();
    const deadline = Date.now() + 75000;
    while (!await reveal.isEnabled() && Date.now() < deadline) {
      const advance = button("Advance challenge window");
      if (await advance.isVisible() && await advance.isEnabled()) await advance.click();
      await page.waitForTimeout(750);
    }
    await reveal.click();
    const result = page.locator(".lantern");
    await result.waitFor();
    assert.equal((await result.innerText()).trim(), expected);
    const log = await page.locator(".steps").allTextContents();
    assert.match(log.join(" "), /4627-byte ML-DSA-87 signature/);
    assert.match(log.join(" "), /ML-KEM-1024 envelope/);
  }

  if (!process.argv.includes("--docs-only")) {
    await route("");
    await page.locator(".decision").getByText("Approved", {exact:true}).waitFor();
    await button("Inspect next application").click();
    await page.locator(".decision").getByText("Declined", {exact:true}).waitFor();
    await button("Inspect next application").click();
    assert.equal(await page.locator(".vault-render").evaluate(img => getComputedStyle(img).transform), "none");
    await capture("landing");
    await page.setViewportSize({ width: 1440, height: 810 });
    await page.screenshot({ path: fileURLToPath(new URL("featured.jpg", shots)), quality: 94 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.locator(".hero-scene").hover({ position: { x: 40, y: 40 } });
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".vault-render")).transform !== "none");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button("All").click();
    assert.equal(await page.locator(".case-grid a").count(), 11);
  }
  if (!process.argv.includes("--docs-only") && !process.argv.includes("--presentation")) {
    await route("pay");
    // The Docker scenario ends with Alice holding 5 cQOR.
    await button("Encrypt & send").click();
    await page.getByText(/pqcVerify accepted/).waitFor();
    await settleAndReveal("4.5 QOR");
    await capture("pay");

    await route("mandate");
    const hando = page.getByRole("region", { name: "Built on Fhish" });
    await hando.waitFor();
    assert.equal(await hando.getByRole("link", { name: /Hando desk/ }).getAttribute("href"), "https://hando-qorechain.vercel.app");
    assert.equal(await hando.getByRole("link", { name: /GitHub/ }).getAttribute("href"), "https://github.com/nickthelegend/hando");
    await capture("mandate");

    await route("score");
    await button("Encrypt & apply").click();
    await page.getByText(/submitted ·/).waitFor();
    await settleAndReveal("840 points");
    await page.locator(".card").first().getByText("approved", { exact: true }).waitFor();
    await capture("score");

    await route("verify");
    const select = page.getByLabel("Choose a posted result");
    const option = select.locator('optgroup[label*="final"] option').first();
    await option.waitFor({ state: "attached" });
    await select.selectOption(await option.getAttribute("value"));
    await button("Verify").click();
    await page.getByText(/verifyResult → true/).waitFor();
    await page.getByText("fraud: bond slashed", { exact: true }).waitFor();
    await page.locator(".receipt summary").first().click();
    await capture("verify");

    await route("overview");
    await page.getByRole("heading", { name: "Live operations" }).waitFor();
    await capture("overview");
  }

  await page.goto(origin + "/docs/");
  await page.getByRole("heading", { name: "Introduction", exact:true }).waitFor();
  await capture("docs");
  await page.getByRole("searchbox").fill("allowThis");
  await page.getByRole("link", { name: "allowThis(euint64)", exact:true }).click();
  await page.getByRole("heading", { name: "Solidity API", exact:true }).waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const allow = page.locator(".source-block").filter({has: page.getByText("FHE.allowThis(next);", {exact:true})});
  await allow.getByRole("button").click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /FHE\.allowThis/);
  await page.goto(origin + "/docs/#quickstart");
  const release = "https://github.com/nickthelegend/fhish-qorechain/releases/download/v0.1.0/";
  for (const [manager, command] of [["pnpm","pnpm add"],["yarn","yarn add"],["npm","npm install"]]) {
    await page.getByRole("tab", {name:manager, exact:true}).click();
    assert.equal(await page.locator(".install pre").innerText(),
      command + " " + release + "fhish-solidity-0.1.0.tgz " + release + "fhish-sdk-0.1.0.tgz");
  }
  // Exercise every sidebar route, bundled example file and MDX code component.
  const links = await page.locator(".topics a").evaluateAll(as => as.map(a => ({url: a.href, title: a.textContent.trim()})));
  const sourceFiles = new Set();
  for (const {url, title} of links) {
    await page.goto(url);
    await page.getByRole("heading", {level: 1, name: title, exact: true}).waitFor();
    assert.ok(await page.locator(".doc-body h2").count(), url);
    const sources = await page.locator(".doc-files a").evaluateAll(as => as.map(a => a.href));
    if ((await page.locator(".doc-group").textContent()) === "Applications") assert.ok(sources.length, url);
    for (const href of sources) sourceFiles.add(href);
  }
  for (const href of sourceFiles) {
    const response = await page.request.get(href);
    assert.equal(response.status(), 200, href);
    assert.doesNotMatch((await response.text()).slice(0, 150), /<!doctype html>/i, href);
    await response.dispose();
  }
  await page.setViewportSize({ width:375, height:812 });
  await page.getByRole("button", { name:/Browse & search docs/ }).click();
  await page.getByRole("searchbox").fill("Encrypted voting");
  await page.getByRole("link", { name:"Encrypted voting", exact:true }).first().click();
  await page.getByRole("heading", { name:"Encrypted voting", exact:true }).waitFor();
  await capture("secret-tally");
  if (process.argv.includes("--presentation")) {
    await route("overview");
    await page.getByRole("navigation", {name:"Application views"}).waitFor();
    assert.deepEqual(await page.locator(".tabs a").allTextContents(),
      ["Overview", "Pay", "Auction", "Trade", "Mandate", "Score", "Examples", "Verify", "Cosmos"]);
    await page.locator(".tabs").getByRole("link", {name:"Pay", exact:true}).click();
    await page.locator(".view-title h1").waitFor();
    await page.route("https://evm-testnet.qore.host/**", route=>route.abort());
    await page.goto(origin);
    await page.getByText("RPC unavailable", {exact:true}).first().waitFor();
    assert.equal(await page.locator(".stats-inner strong").first().innerText(), "—");
    await page.unrouteAll();
    await button("Retry read").click();
    await page.locator(".decision").getByText("Approved", {exact:true}).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("Browser flow passed.");
} finally {
  await browser.close();
}
