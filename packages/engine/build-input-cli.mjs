import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import fs from "node:fs";
import {createHash} from "node:crypto";
const root = fileURLToPath(new URL("../../",import.meta.url));
const require = createRequire(new URL("../dashboard/package.json",import.meta.url));
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");
const outfile = process.argv[2];
if (!outfile) throw Error("usage: node packages/engine/build-input-cli.mjs OUTPUT.mjs");
await esbuild.build({absWorkingDir:root, entryPoints:["packages/engine/input_proof.mjs"], outfile:path.resolve(outfile),
  bundle:true, platform:"node", format:"esm", target:"node22", minify:true, legalComments:"eof", logLevel:"silent"});
console.log(createHash("sha256").update(fs.readFileSync(outfile)).digest("hex")+"  "+path.basename(outfile));
