// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import solc from "solc";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const refs = process.env.FHISH_REFS ?? path.resolve(root, "../../../refs-fhe");
const repositories = {
  oz:["openzeppelin-confidential-contracts","d9927bebaa0ac90717a13f0b4db3022346365afd"],
  zama:["forge-fhevm","062a5f037618206179addae3ef86f7d47a38ce18"],
  fhenix:["fhenix-confidential-contracts","9eb5f46b686fbf2070cbe2caf4704fa959102e6e"],
};
const inputs = [
  "fhish/compat/CompatRuntime.sol",
  "oz/contracts/mocks/docs/ERC7984MintableBurnable.sol", "example/Wrapper.sol",
  "zama/fixtures/consumer/src/ConfidentialCounter.sol", "zama/test/mocks/SampleEncryptedToken.sol",
  "fhenix/contracts/test/FHERC20_Harness.sol", "fhenix/contracts/test/MockFherc20Vault.sol"
];

function readSource(name) {
  const [prefix, ...parts] = name.split("/");
  const file = parts.join("/");
  if (Object.hasOwn(repositories,prefix)) {
    const [dir, rev] = repositories[prefix];
    return execFileSync("git", ["-C",path.join(refs,dir),"show",rev+":"+file], {encoding:"utf8"});
  }
  if (prefix === "fhish") return fs.readFileSync(path.join(root,"packages/solidity",file),"utf8");
  if (prefix === "example") return fs.readFileSync(path.join(here,"../oz-erc7984",file),"utf8");
  if (prefix === "@openzeppelin") return fs.readFileSync(path.join(here,"node_modules",name),"utf8");
  throw Error("Unresolved Solidity import "+name);
}

export function compile() {
  const remappings = [
    "@fhevm/solidity/lib/FHE.sol=fhish/compat/FHE.sol",
    "encrypted-types/EncryptedTypes.sol=fhish/FHE.sol",
    "@fhevm/solidity/config/ZamaConfig.sol=fhish/compat/ZamaConfig.sol",
    "@fhenixprotocol/cofhe-contracts/FHE.sol=fhish/compat/FHE.sol",
  ];
  const input = {language:"Solidity",sources:Object.fromEntries(inputs.map(file=>[file,{content:readSource(file)}])),
    settings:{optimizer:{enabled:true,runs:200},viaIR:true,evmVersion:"cancun",remappings,
      outputSelection:{"*":{"*":["abi","evm.bytecode","evm.deployedBytecode","metadata"]}}}};
  const output = JSON.parse(solc.compile(JSON.stringify(input), {import:name=>{
    try { return {contents:readSource(name)}; } catch (e) { return {error:e.message}; }
  }}));
  const errors = output.errors?.filter(e=>e.severity==="error") ?? [];
  if (errors.length) throw Error(errors.map(e=>e.formattedMessage).join("\n"));
  const artifacts = {};
  for (const file of inputs) Object.assign(artifacts,output.contracts[file]);
  return artifacts;
}

export function linkedBytecode(artifact, runtime, deployed = false) {
  const bytecode = deployed ? artifact.evm.deployedBytecode : artifact.evm.bytecode;
  let code = bytecode.object;
  for (const [file, libs] of Object.entries(bytecode.linkReferences)) {
    for (const [name, sites] of Object.entries(libs)) {
      if (!runtime || file !== "fhish/compat/CompatRuntime.sol" || name !== "CompatRuntimeAddress") throw Error("Unknown Solidity link "+file+":"+name);
      for (const {start,length} of sites) {
        if (length !== 20) throw Error("Invalid address link");
        code = code.slice(0,2*start) + runtime.slice(2).toLowerCase() + code.slice(2*(start+length));
      }
    }
  }
  if (!/^[0-9a-f]+$/i.test(code)) throw Error("Invalid linked creation code");
  return "0x"+code;
}
