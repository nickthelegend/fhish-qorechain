// MIT · Copyright (c) 2026 Nivesh Gajengi
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../../packages/node/src/lib.mjs";

const dashboard = createRequire(new URL("../../packages/dashboard/package.json",import.meta.url));
const sdk = createRequire(new URL("../../packages/sdk/package.json",import.meta.url));

export async function proveInBrowser(relayer, context, value, deployment) {
  const {chromium} = dashboard("playwright");
  const {build} = createRequire(dashboard.resolve("vite/package.json"))("esbuild");
  const bundle = await build({stdin:{contents:'export {encrypt,fetchProofKeys} from "./browser.js"',
    resolveDir:path.join(ROOT,"packages/sdk/src")},format:"esm",bundle:true,write:false,logLevel:"silent"});
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({executablePath:process.env.FHISH_CHROMIUM ?? (fs.existsSync(chrome) ? chrome : undefined)});
  try {
    const page = await browser.newPage();
    const origin = "http://localhost:18765";
    const headers = {"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp"};
    await page.route(origin+"/**",async route=>{
      const file = new URL(route.request().url()).pathname;
      if (file === "/") return route.fulfill({headers,contentType:"text/html",body:"<!doctype html><title>Fhish proof test</title>"});
      if (file === "/sdk.js") return route.fulfill({headers,contentType:"text/javascript",body:bundle.outputFiles[0].text});
      if (file === "/tfhe_bg.wasm") return route.fulfill({headers,contentType:"application/wasm",path:path.join(path.dirname(sdk.resolve("tfhe")),"tfhe_bg.wasm")});
      if (file === "/keys/public" || file === "/keys/crs") return route.fulfill({response:await route.fetch({url:relayer+file}),headers});
      return route.abort();
    });
    await page.goto(origin);
    return await page.evaluate(async ({context, value, deployment})=>{
      const sdk = await import("/sdk.js");
      const {publicKey,crsBytes} = await sdk.fetchProofKeys(location.origin,deployment);
      return sdk.encrypt(publicKey,BigInt(value),{context,crsBytes});
    },{context,value:String(value),deployment});
  } finally { await browser.close(); }
}
