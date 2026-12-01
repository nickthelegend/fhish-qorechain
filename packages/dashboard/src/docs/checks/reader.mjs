// Run against a built preview or production. Collect the exact examples visible to readers.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const [origin, output, shots] = process.argv.slice(2);
if (!origin || !output) throw Error("Usage: node reader.mjs ORIGIN OUTPUT_DIRECTORY [SCREENSHOT_DIRECTORY]");
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({headless:true, executablePath:process.env.FHISH_CHROMIUM || (existsSync(chrome) ? chrome : undefined)});
const links = new Set(), snippets = new Map(), routes = new Map(), anchors = new Map();
const errors = [];
const normalize = url => url.startsWith(origin + "/") ? url.slice(origin.length) : url;

async function collect(page, route) {
  const result = await page.locator(".doc-body").evaluate(article => ({
    links: [...article.querySelectorAll("a")].map(a => a.href),
    anchors: [...article.querySelectorAll("[id]")].map(e => e.id),
    blocks: [...article.querySelectorAll(".source-block")].map(block => ({
      label: block.querySelector(".source-bar > span").textContent,
      code: block.querySelector("pre code").textContent,
    })),
  }));
  for (const link of result.links) links.add(normalize(link));
  const pageId = route.split("/")[0];
  if (!anchors.has(pageId)) anchors.set(pageId, new Set());
  for (const id of result.anchors) anchors.get(pageId).add(id);
  for (const block of result.blocks) snippets.set(route + "\n" + block.code, {route,...block});
}

try {
  await mkdir(output, {recursive:true});
  if (shots) await mkdir(shots, {recursive:true});
  for (const width of [375, 1440]) {
    const page = await browser.newPage({viewport:{width,height:width === 375 ? 812 : 900}, reducedMotion:"reduce"});
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/docs/", {waitUntil:"domcontentloaded"});
    await page.getByRole("heading", {level:1, name:"Introduction",exact:true}).waitFor();
    if (width === 375) await page.getByRole("button", {name:"Browse & search docs"}).click();
    for (const item of await page.locator(".topics a").evaluateAll(items => items.map(a => [a.pathname.split("/")[2] || "overview", a.textContent]))) {
      routes.set(...item);
    }

    for (const href of await page.locator(".doc-mast a, .topics a").evaluateAll(items => items.map(a => a.href))) links.add(normalize(href));

    for (const [id,title] of routes) {
      await page.goto(origin + (id === "overview" ? "/docs/" : "/docs/" + id + "/"), {waitUntil:"domcontentloaded"});
      await page.getByRole("heading", {level:1, name:title, exact:true}).waitFor();
      await page.evaluate(async () => { await document.fonts.ready; await document.querySelector(".doc-hero img").decode(); });
      assert.ok(await page.locator(".doc-body h2").count(), id);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + "px overflow: " + id);
      for (const group of await page.locator(".doc-files").all()) assert.ok(await group.locator("a").count(), "Missing files: " + id);
      await collect(page,id);

      if (shots && (id === "overview" || id === "voting")) {
        const name = id === "overview" ? "docs" : "secret-tally";
        await page.evaluate(() => window.scrollTo(0,0));
        await page.screenshot({path:join(shots, name + "-" + width + ".jpg"), quality:88, fullPage:true});
      }
      if (id === "interfaces") {
        const select = page.getByLabel("Contract or interface");
        for (const name of await select.locator("option").allTextContents()) {
          await select.selectOption(name);
          await page.locator(".abi-reference h2").filter({hasText:new RegExp("^"+name+"$")}).waitFor();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + "px overflow: " + name);
          await collect(page,id+"/"+name.toLowerCase());
        }
      }
      if (id === "quickstart") {
        for (const manager of ["pnpm","yarn","npm"]) {
          await page.getByRole("tab", {name:manager,exact:true}).click();
          assert.match(await page.locator(".install pre").innerText(), new RegExp("^"+manager+" "));
          await collect(page,id);
        }
      }
      if (id === "relayer") {
        await page.getByRole("button",{name:"Check Diana services"}).click();
        await page.getByRole("status").filter({hasText:/^Checked /}).waitFor();
        assert.equal(await page.locator(".contract-addresses dd").count(),6);
        const responding = await page.getByRole("link",{name:"Open status JSON"}).count();
        console.log(width+"px: "+responding+"/6 Diana services returned recognized status data");
        await collect(page,id);
      }
    }
    if (width === 375) await page.getByRole("button", {name:"Browse & search docs"}).click();
    for (const [term,destination] of [["ProvenCompactCiphertextList","input-proofs"],["verifyDecryptResultSafe","fhe"],["CompatRuntime","deployments"],["fetchInputCrs","sdk"]]) {
      await page.getByRole("searchbox").fill(term);
      await page.locator('.topics a[href="/docs/'+destination+'/"]').waitFor();
    }
    await page.getByRole("searchbox").fill("FhishSettlement.verifyResult(");
    await page.getByRole("link", {name:/^FhishSettlement\.verifyResult\(/}).click();
    await page.getByRole("heading", {level:3, name:/^function verifyResult\(/}).waitFor();
    await page.waitForFunction(() => document.activeElement.id === location.hash.slice(1));
    if (width === 375) await page.getByRole("button", {name:"Browse & search docs"}).click();
    await page.getByRole("searchbox").fill("allowThis");
    await page.getByRole("link",{name:"allowThis(euint64)",exact:true}).click();
    await page.getByRole("heading",{level:1,name:"Solidity API"}).waitFor();
    await page.context().grantPermissions(["clipboard-read","clipboard-write"], {origin});
    const copy = page.locator(".source-block").filter({has:page.getByText("FHE.allowThis(next);",{exact:true})});
    await copy.getByRole("button").click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()),"FHE.allowThis(next);");
    const destinations = [
      ["/", "Compute on sealed data."], ["/payment/", "Follow a private payment."],
      ["/#/overview", "Protocol overview"], ["/#/pay", "Private payments"],
      ["/#/mandate", "Spending mandate"], ["/#/score", "Encrypted scoring"],
      ["/#/verify", "Watchtower & batches"], ["/#/cosmos", "Cosmos ledger."],
    ];
    for (const [path, title] of destinations) {
      await page.goto(origin + path, {waitUntil:"domcontentloaded"});
      await page.getByRole("heading", {level:1, name:title, exact:true}).waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + "px overflow: " + path);
    }
    await page.close();
    console.log(width + "px:", routes.size, "documentation pages, all contract selectors and", destinations.length, "site destinations");
  }
  for (const href of links) {
    if (!href.startsWith("/docs/")) continue;
    const url = new URL(href, origin);
    const page = url.pathname.split("/")[2] || "overview";
    const anchor = url.hash.slice(1);
    assert.ok(routes.has(page),href);
    if (anchor) assert.ok(anchors.get(page)?.has(anchor),href);
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(output,"routes.json"),JSON.stringify(Object.fromEntries(routes),null,2));
  await writeFile(join(output,"links.json"),JSON.stringify([...links].sort(),null,2));
  await writeFile(join(output,"snippets.json"),JSON.stringify([...snippets.values()],null,2));
  console.log(links.size, "distinct article links;", snippets.size, "rendered code samples");
} finally {
  await browser.close();
}
