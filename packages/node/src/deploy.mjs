// Deploy the Fhish contracts.
//
//   node packages/node/src/deploy.mjs --network local     (the devchain; dev accounts from the public test mnemonic)
//   node packages/node/src/deploy.mjs --network diana     (qorechain-diana; accounts from .env, which setup.mjs wrote)
//
// On QoreChain every EVM sender needs a registered ML-DSA-87 key and an open EVM window, and contract creation needs
// an UNSCOPED window: open one for the deployer before running this (docs/DEPLOY.md). Writes deployments/<network>.json.
import fs from "node:fs";
import path from "node:path";
import { parseEther } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { ROOT, artifact, clients, deploymentsFile, NETWORKS } from "./lib.mjs";

const DEV_MNEMONIC = "test test test test test test test test test test test junk";
export const DEV_ROLES = ["deployer", "coprocessor", "node0", "node1", "node2", "alice", "bob", "watcher", "agent", "lender"];

export function accountKeys(network) {
  if (network === "local") {
    return Object.fromEntries(DEV_ROLES.map((r, i) => [r, "0x" + Buffer.from(mnemonicToAccount(DEV_MNEMONIC, { addressIndex: i }).getHdKey().privateKey).toString("hex")]));
  }
  const envFile = path.join(ROOT, ".env");
  if (!fs.existsSync(envFile)) throw new Error("Setup required: .env with FHISH_*_KEY accounts (run setup.mjs --network diana)");
  const env = Object.fromEntries(fs.readFileSync(envFile, "utf8").split("\n").filter((l) => l.startsWith("FHISH_")).map((l) => l.split("=")));
  const map = { deployer: "DEPLOYER", coprocessor: "COPROCESSOR", node0: "NODE0", node1: "NODE1", node2: "NODE2", alice: "USER_ALICE", bob: "USER_BOB", watcher: "WATCHER", agent: "AGENT", lender: "LENDER" };
  return Object.fromEntries(Object.entries(map).map(([r, k]) => [r, env[`FHISH_${k}_KEY`]]));
}

// A small quantized linear model (public): score = bias + 3*income_band + 2*years_repaid + 5*savings_band.
export const SCORE_MODEL = { weights: [3n, 2n, 5n], bias: 100n, threshold: 700n };

const PARAMS = {
  local: { challengeWindow: 5n, challengeBond: parseEther("0.5"), coprocessorBond: parseEther("2"), requireChainPqcKey: true },
  diana: { challengeWindow: 60n, challengeBond: parseEther("0.5"), coprocessorBond: parseEther("1"), requireChainPqcKey: true },
};

export async function deploy(network, { writeManifest = true, keyDir = path.join(ROOT, ".data", network, "keys") } = {}) {
  const pub = JSON.parse(fs.readFileSync(path.join(keyDir, "public.json"), "utf8"));
  const keys = accountKeys(network);
  const { pub: client, wallet } = clients(network, keys.deployer);
  const cop = clients(network, keys.coprocessor);
  const p = PARAMS[network];
  const startBlock = await client.getBlockNumber();
  const out = { network, chainId: NETWORKS[network].chainId, deployedAt: Number(startBlock), deployer: wallet.account.address, coprocessorAccount: cop.account.address, params: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.toString()])), txs: {} };

  async function create(name, args) {
    const a = artifact(name);
    const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, gas: 8_000_000n });
    const rc = await client.waitForTransactionReceipt({ hash });
    if (rc.status !== "success" || !rc.contractAddress) throw new Error(`${name} deploy reverted (${hash})`);
    out.txs[name] = { hash, gasUsed: rc.gasUsed.toString(), block: Number(rc.blockNumber) };
    console.log(JSON.stringify({ deployed: name, address: rc.contractAddress, gas: rc.gasUsed.toString() }));
    return rc.contractAddress;
  }

  out.executor = await create("FhishExecutor", [pub.coprocessor.mldsaKeyHash]);
  out.committee = await create("FhishCommittee", [pub.nodes.map((n) => n.mldsaKeyHash), 2]);
  out.settlement = await create("FhishSettlement", [out.executor, out.committee, cop.account.address, p.challengeWindow, p.challengeBond]);
  out.sealKeys = await create("SealKeyRegistry", [p.requireChainPqcKey]);
  out.oracle = await create("FhishDecryptionOracle", [out.executor, out.settlement, out.committee, out.sealKeys]);
  out.token = await create("ConfidentialQOR", [out.executor, out.oracle]);
  const roles = Object.fromEntries(Object.entries(keys).map(([r, k]) => [r, clients(network, k).account.address]));
  out.mandate = await create("SpendMandate", [out.executor, out.oracle, out.token, roles.alice, roles.agent]);
  out.score = await create("EncryptedScore", [out.executor, out.oracle, roles.lender, SCORE_MODEL.weights, SCORE_MODEL.bias, SCORE_MODEL.threshold]);
  out.scoreModel = { weights: SCORE_MODEL.weights.map(String), bias: String(SCORE_MODEL.bias), threshold: String(SCORE_MODEL.threshold) };
  out.roles = roles;
  out.keySetId = pub.keySetId;
  out.inputProofScheme = pub.tfhe.input_proof ?? "legacy";
  if (pub.tfhe.input_proof) {
    out.inputKeyHash = pub.tfhe.compact_key_keccak256;
    out.inputCrsHash = pub.tfhe.crs_keccak256;
  }
  out.coprocessorKeyHash = pub.coprocessor.mldsaKeyHash;
  out.coprocessorBondWei = p.coprocessorBond.toString();

  const bondTx = await cop.wallet.writeContract({ address: out.settlement, abi: artifact("FhishSettlement").abi, functionName: "postBond", value: p.coprocessorBond });
  await client.waitForTransactionReceipt({ hash: bondTx });
  out.txs.postBond = { hash: bondTx };
  if (writeManifest) {
    fs.mkdirSync(path.dirname(deploymentsFile(network)), { recursive: true });
    fs.writeFileSync(deploymentsFile(network), JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ deployment: path.relative(ROOT, deploymentsFile(network)) }));
  }
  return out;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const i = process.argv.indexOf("--network");
  await deploy(i > 0 ? process.argv[i + 1] : "local");
}
