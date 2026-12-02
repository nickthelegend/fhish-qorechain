// Build the browser app first so the static pages use its original styles and asset URLs.
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const dashboard = fileURLToPath(new URL("../", import.meta.url));
const repo = path.resolve(dashboard, "../..");
const out = path.resolve(process.argv[2] || path.join(dashboard, "dist"));
process.chdir(dashboard);
const origin = "https://fhish-qorechain.vercel.app";
const config = { root: dashboard, configLoader: "runner" };
await build({ ...config, build: { outDir: out } });
const landing = await fs.readFile(path.join(out, "index.html"), "utf8");
const docs = await fs.readFile(path.join(out, "docs/index.html"), "utf8");
const proof = docs.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<link\b[^>]*rel="modulepreload"[^>]*>|<noscript>[\s\S]*?<\/noscript>/g, "");
const escape = value => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const urls = [];
const renderer = await fs.mkdtemp(path.join(dashboard, ".prerender-"));
try {
  await build({ ...config, publicDir: false, build: { ssr: "src/prerender.jsx", outDir: renderer } });
  const { renderPages } = await import(pathToFileURL(path.join(renderer, "prerender.js")));
  for (const page of renderPages()) {
    const template = page.url === "/proof" ? proof : page.url === "/" ? landing : docs;
    const url = origin + page.url;
    const metadata = [
      `<link rel="canonical" href="${url}">`,
      `<meta property="og:title" content="${escape(page.title)}">`,
      `<meta property="og:description" content="${escape(page.description)}">`,
      `<meta property="og:url" content="${url}">`,
      `<meta property="og:image" content="${origin}/featured.jpg">`,
      '<meta name="twitter:card" content="summary_large_image">',
    ].join("\n");
    const html = template
      .replace(/<title>.*?<\/title>/, () => "<title>" + escape(page.title) + "</title>")
      .replace(/<meta name="description"[^>]*>/, () => '<meta name="description" content="' + escape(page.description) + '">')
      .replace("</head>", () => metadata + "\n</head>")
      .replace('<div id="root"></div>', () => '<div id="root">' + page.body + '</div>');
    const dir = path.join(out, page.url);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "index.html"), html);
    urls.push(origin + page.url);
  }
} finally {
  await fs.rm(renderer, { recursive: true, force: true });
}
await fs.writeFile(path.join(out, "sitemap.xml"), [
  '<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map(url => '  <url><loc>' + escape(url) + '</loc></url>'), '</urlset>', '',
].join("\n"));
await fs.writeFile(path.join(out, "robots.txt"), "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n");

await fs.copyFile(path.join(repo, "docs/shots/featured.jpg"), path.join(out, "featured.jpg"));
const proofDir = path.join(out, "proof");
await fs.copyFile(path.join(repo, "deploy/demo/proof/latency-diana.json"), path.join(proofDir, "latency-diana.json"));
const files = [
  "qoreseal-native-registry.json",
  "rdk-67-payload.bin", "rdk-67-native-calldata.json", "rdk-67-evm-calldata.hex", "rdk-67-local-replay.json",
  "hosted-payments-original.json", "hosted-payments-capped.json", "custody-diana.json", "custody-ceremony.json",
  "automated-challenge-local.json", "challenge-watch-diana.json", "public-replay-diana.json", "watchtower-epochs-diana.json", "watchtower-workstation-diana.json",
  "dealer-rehearsal-diana.json", "dealer-rehearsal-anchor-diana.json", "proof-checkpoint-diana.json",
  "input-policy-diana.json", "input-verifier-diana.json", "input-verifier-diana.json.proven.bin",
  "input-verifier-diana.json.ordinary.bin", "settlement-recovery-payment-diana.json",
  "dealer-transcript-diana.json", "ceremony-verification-diana.json",
  "apps-browser-diana.json", "apps-api-trade-diana.json", "apps-privacy-scan-diana.json",
];
for (const file of files) await fs.copyFile(path.join(repo, "docs/proof", file), path.join(proofDir, file));
for (const script of ["verify-ceremony.mjs", "challenge-watch.mjs"]) {
  await fs.copyFile(path.join(repo, "scripts", script), path.join(proofDir, script));
}
await fs.copyFile(path.join(repo, "deployments/diana.json"), path.join(proofDir, "diana.json"));
execFileSync(process.execPath, [path.join(repo, "packages/engine/build-input-cli.mjs"), path.join(proofDir, "input_proof.mjs")], { stdio: "inherit" });
console.log("Rendered " + urls.length + " pages and their sitemap.");
