// Copy the contract ABIs and the deployments the dashboard needs into src/generated (gitignored outputs are not
// used: the dashboard ships what the repo built). --check only verifies they exist.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const out = path.join(here, "../src/generated");
const names = ["FhishExecutor", "FhishSettlement", "FhishDecryptionOracle", "FhishCommittee", "SealKeyRegistry", "ConfidentialQOR", "SpendMandate", "EncryptedScore"];
const abis = {};
for (const n of names) {
  const f = path.join(root, "packages/contracts/out", `${n}.sol`, `${n}.json`);
  if (!fs.existsSync(f)) throw new Error(`${f} missing: run forge build in packages/contracts`);
  abis[n] = JSON.parse(fs.readFileSync(f, "utf8")).abi;
}
const deployments = {};
for (const net of ["local", "diana"]) {
  const f = path.join(root, "deployments", `${net}.json`);
  if (fs.existsSync(f)) deployments[net] = JSON.parse(fs.readFileSync(f, "utf8"));
}
const pub = {};
for (const net of ["local", "diana"]) {
  const f = path.join(root, ".data", net, "keys", "public.json");
  if (fs.existsSync(f)) {
    const p = JSON.parse(fs.readFileSync(f, "utf8"));
    pub[net] = { keySetId: p.keySetId, nodes: p.nodes.map((n) => ({ index: n.index, mldsaKeyHash: n.mldsaKeyHash })), coprocessor: { mldsaKeyHash: p.coprocessor.mldsaKeyHash } };
  }
}
// Use the compiler's external ABI for the application, protocol and token references.
const library = path.join(root, "packages/solidity");
const interfaces = {};
for (const entry of fs.readdirSync(library, {recursive: true, withFileTypes: true})) {
  if (!entry.isFile() || !entry.name.endsWith(".sol")) continue;
  const sourcePath = path.join(entry.parentPath, entry.name);
  // The compatibility examples compile their linked router separately with the upstream sources.
  const section = path.relative(library, sourcePath).split(path.sep)[0];
  if (section === "testing" || section === "compat") continue;
  const source = fs.readFileSync(sourcePath, "utf8");
  for (const [, name] of source.matchAll(/^\s*(?:abstract +)?(?:contract|interface) (\w+)/gm)) {
    const artifact = path.join(root, "packages/contracts/out", entry.name, name + ".json");
    const abi = JSON.parse(fs.readFileSync(artifact, "utf8")).abi;
    interfaces[name] = abi.filter(item => item.type === "function");
  }
}
if (process.argv.includes("--check")) {
  console.log(JSON.stringify({ abis: Object.keys(abis).length, deployments: Object.keys(deployments) }));
  process.exit(0);
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "abi.json"), JSON.stringify(abis));
fs.writeFileSync(path.join(out, "deployments.json"), JSON.stringify({ deployments, public: pub }));
console.log(JSON.stringify({ abis: Object.keys(abis).length, deployments: Object.keys(deployments) }));
fs.writeFileSync(path.join(out, "interfaces.json"), JSON.stringify(interfaces));
