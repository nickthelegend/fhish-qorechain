// A real browser exercise against a fresh Docker e2e deployment. The sends,
// local block advancement and reveals below change the local demo accounts.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const shots = new URL("../../../docs/shots/", import.meta.url);
const origin = "http://localhost:5190";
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
        window.scrollTo(0, 0);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}px`);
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
    await page.getByLabel("Inspect batch fingerprint").waitFor();
    await capture("landing");
    await page.setViewportSize({ width: 1440, height: 810 });
    await page.screenshot({ path: fileURLToPath(new URL("featured.jpg", shots)), quality: 94 });

    await route("pay");
    // The Docker scenario ends with Alice holding 5 cQOR.
    await button("Encrypt & send").click();
    await page.getByText(/pqcVerify accepted/).waitFor();
    await settleAndReveal("4.5 QOR");
    await capture("pay");

    await route("mandate");
    await button("Try to read the limit").click();
    await page.getByText(/NotAllowed/).waitFor();
    await settleAndReveal("0.1 QOR");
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

  await page.goto(origin + "/docs");
  await page.getByRole("heading", { name: "Developer overview" }).waitFor();
  await capture("docs");
  await page.getByRole("searchbox").fill("allowThis");
  await page.getByRole("link", { name: "allowThis(euint64)", exact: true }).click();
  await page.getByRole("heading", { name: "FHE.sol reference" }).waitFor();
  const example = page.locator("section").filter({ has: page.getByRole("heading", { name: "allowThis(euint64)", exact: true }) });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await example.getByRole("button").click();
  await example.getByText("Copied", { exact: true }).waitFor();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /FHE\.allowThis/);
  await page.setViewportSize({ width: 375, height: 812 });
  await button("Browse & search docs").click();
  await page.getByRole("searchbox").fill("Secret Tally");
  await page.getByRole("link", { name: "Build Secret Tally", exact: true }).first().click();
  await page.getByRole("heading", { name: "Build Secret Tally" }).waitFor();
  await capture("secret-tally");
  assert.deepEqual(errors, []);
  console.log("Browser flow passed.");
} finally {
  await browser.close();
}
