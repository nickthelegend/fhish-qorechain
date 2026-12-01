// Compile the exact text collected by reader.mjs. Wallet broadcasts and operator commands are parsed offline.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, parseAbi, toFunctionSelector } from "viem";

const root = fileURLToPath(new URL("../../../../../",import.meta.url));
const sdk = await import(new URL("../../../../sdk/src/node.js",import.meta.url));
const foundry = await import(new URL("../../../../sdk/src/foundry.js",import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("vite/package.json"))("esbuild");
const samples = JSON.parse(readFileSync(process.argv[2],"utf8"));
const scratch = mkdtempSync(path.join(tmpdir(),"fhish-reader-compile-"));
const texts = new Set();
const natives = [], facade = [], pqc = [];
const abiNames = new Set();
const counts = {};
const generated = JSON.parse(readFileSync(new URL("../../generated/interfaces.json", import.meta.url)));
const additional = JSON.parse(readFileSync(new URL("../extra-contracts.json", import.meta.url)));
const interfaces = {...generated, ...Object.fromEntries(Object.entries(additional).map(([name, abi]) =>
  [name, typeof abi === "string" ? generated[abi] : parseAbi(abi)]))};
const expectedMethods = new Set(Object.entries(interfaces).flatMap(([name, entries]) => entries
  .filter(entry => entry.type === "function")
  .map(entry => name + "/" + toFunctionSelector(entry))));
const types = {
  balance:"euint64", amount:"euint64", next:"euint64", previous:"euint64", current:"euint64", feature:"euint64",
  zero:"euint64", total:"euint64", approved:"ebool", affordable:"ebool", lender:"address", owner:"address",
  ex:"FhishExecutor", app:"FhishApp", settlement:"FhishSettlement", batchId:"uint256", seq:"uint64", handle:"bytes32", digest:"bytes32",
};
const imports = `
import {FHE,euint64,ebool,externalEuint64,externalEbool} from "@fhish/solidity/FHE.sol";
import {FhishApp} from "@fhish/solidity/FhishApp.sol";
import {FhishExecutor} from "@fhish/solidity/FhishExecutor.sol";
import {FhishSettlement} from "@fhish/solidity/FhishSettlement.sol";
import {FhishConfig} from "@fhish/solidity/FhishConfig.sol";
import {FhishDecryptionOracle} from "@fhish/solidity/FhishDecryptionOracle.sol";`;
function source(name,body) {
  const header = body.includes("SPDX-License-Identifier:") ? "" : "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.28;\n";
  writeFileSync(path.join(scratch,"src",name+".sol"), header + body);
}
try {
  mkdirSync(path.join(scratch,"src"));
  mkdirSync(path.join(scratch,"test"));
  const modules = path.join(scratch,"node_modules");
  mkdirSync(path.join(modules,"@fhish"),{recursive:true});
  for (const name of ["sdk","solidity"]) symlinkSync(path.join(root,"packages",name),path.join(modules,"@fhish",name));
  for (const name of ["viem","@qorechain"]) symlinkSync(path.join(root,"packages/sdk/node_modules",name),path.join(modules,name));
  let toml, doubleArtifact;
  for (const {route,label,code} of samples) {
    if (route.startsWith("interfaces")) {
      const [,literal] = code.match(/const abi = parseAbi\(\[(".*")\]\);/);
      const [item] = parseAbi([JSON.parse(literal)]);
      abiNames.add(label + "/" + toFunctionSelector(item));
    }
    if (texts.has(code)) continue;
    texts.add(code);
    const lang = label.toLowerCase();
    const count = type => { counts[type] = (counts[type] ?? 0) + 1; };
    if (lang === "solidity" || lang.endsWith(".sol")) {
      count("Solidity");
      if (code.includes("contract TokenPermissionsTest ")) {
        writeFileSync(path.join(scratch,"test","TokenPermissions.t.sol"),"// SPDX-License-Identifier: MIT\npragma solidity ^0.8.28;\n"+code);
      } else if (code.includes("contract ")) {
        const name = "Example" + texts.size;
        source(name,code);
        if (label === "src/Double.sol") doubleArtifact = path.join(scratch,"out",name+".sol","Double.json");
      }
      else if (/^function /.test(code)) (code.includes("PQC.") ? pqc : facade).push(code);
      else {
        const proof = route === "settlement" ? "bytes32[] memory proof" : "bytes calldata proof";
        natives.push(`function example${texts.size}(externalEuint64 amountInput, externalEbool ballotInput, ${proof}) external {\n${code}\n}`);
      }
    } else if (lang === "toml") {
      count("Foundry config");
      toml = code;
    } else if (lang === "yaml") {
      count("Compose config");
      writeFileSync(path.join(scratch,"override.yml"),code);
      execFileSync("docker",["compose","--env-file","/dev/null","-f",path.join(root,"docker-compose.yml"),"-f",path.join(scratch,"override.yml"),"config","--services"]);
    } else if (lang === "shell" || lang === "sh") {
      count("Shell");
      execFileSync("bash",["-n"],{input:code});
    } else if (lang === "typescript") {
      count("TypeScript declarations");
      const isFoundry = code.includes("exampleSession(");
      const file = isFoundry ? "src/foundry.d.ts" : "index.d.ts";
      const actual = readFileSync(path.join(root,"packages/sdk",file),"utf8").replace('"../index.js"','"@fhish/sdk"');
      assert.equal(code.trim(),actual.trim(),file);
      for (const name of Object.keys(isFoundry ? foundry : sdk)) assert.match(code,new RegExp("\\b"+name+"\\b"));
      writeFileSync(path.join(scratch,isFoundry ? "foundry.d.ts" : "main.d.ts"),code);
    } else {
      count(route.startsWith("interfaces") ? "ABI modules" : "JavaScript modules");
      esbuild.transformSync(code,{loader:"js",format:"esm",target:"es2022"});
      if (code.includes('from "@fhish/sdk"')) {
        esbuild.buildSync({
          stdin:{contents:code,resolveDir:scratch,sourcefile:label + ".mjs"},
          bundle:true,write:false,format:"esm",platform:"browser",target:"es2022",logLevel:"silent",
        });
      }
      if (lang.endsWith("/run.mjs")) assert.equal(code,readFileSync(path.join(root,"examples",label),"utf8").trim());
    }
  }
  source("CallSites",imports+"\ncontract CallSites {\n"+Object.entries(types).map(([name,type])=>type+" "+name+";").join("\n")+"\n"+natives.join("\n")+"\n}");
  source("FacadeExamples",`import {FHE,sharedEuint64,sharedEbool} from "@fhish/solidity/compat/FHE.sol";
import {ebool,euint64,externalEuint64} from "@fhish/solidity/FHE.sol";
import {CompatRuntime} from "@fhish/solidity/compat/CompatRuntime.sol";
library FacadeExamples {\n${facade.join("\n")}\n}`);
  source("PQCExamples",'import {PQC} from "@fhish/solidity/lib/PQC.sol";\nlibrary PQCExamples {\n'+pqc.join("\n")+"\n}");
  assert.ok(toml);
  assert.deepEqual(abiNames,expectedMethods,"The reader must document every callable interface method");
  const viemRequire = createRequire(require.resolve("viem/package.json"));
  const tsc = path.join(path.dirname(viemRequire.resolve("typescript/package.json")),"bin/tsc");
  execFileSync(process.execPath,[tsc,"--noEmit","--target","esnext","--module","esnext","--moduleResolution","bundler",
    path.join(scratch,"main.d.ts"),path.join(scratch,"foundry.d.ts")]);
  writeFileSync(path.join(scratch,"foundry.toml"),toml);
  execFileSync("forge",["build","--offline","--root",scratch],{maxBuffer:16*1024*1024});
  const testResult = execFileSync("forge",["test","--offline","--root",scratch,"--match-contract","TokenPermissionsTest"],{encoding:"utf8",maxBuffer:16*1024*1024});
  assert.match(testResult,/\[PASS\] testIssuerPermission\(\)/);
  if (process.env.FHISH_DOCS_LIVE === "1") {
    const diana = JSON.parse(readFileSync(path.join(root,"docs/proof/consumer-install.json"))).networks.diana;
    const {bytecode} = JSON.parse(readFileSync(doubleArtifact));
    const client = createPublicClient({transport:http("https://evm-testnet.qore.host")});
    assert.equal(await client.getChainId(),9800);
    const gas = await client.estimateGas({account:diana.user,data:bytecode.object});
    assert.ok(gas > 0n);
    console.log("Diana simulated the compiled Double constructor:", gas.toString(), "gas");
  }
  console.log(counts,abiNames.size,"unique ABI methods compiled");
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
