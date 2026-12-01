import fs from "node:fs";
import { performance } from "node:perf_hooks";
import { serviceWindow } from "../../cosmos/window.mjs";
import { clients, loadDeployment, readSecret } from "../../packages/node/src/lib.mjs";
import { startCoprocessor } from "../../packages/node/src/coprocessor.mjs";
import { startNode } from "../../packages/node/src/kms-node.mjs";

const role = process.env.FHISH_ROLE;
if (!/^(coprocessor|node[012])$/.test(role ?? "")) throw Error("Unknown Fhish service role");
const network = "diana";
const deployment = loadDeployment(network);
const signerFile = "/run/secrets/service-signer";
const connection = clients(network, readSecret(signerFile));
const { pub, account, wallet } = connection;
if (await pub.getChainId() !== deployment.chainId || account.address.toLowerCase() !== deployment.roles[role].toLowerCase()) {
  throw Error("Setup required · check the Diana RPC and service signer");
}
const keyDir = "/repo/.data/diana/keys";
if (JSON.parse(fs.readFileSync(keyDir + "/tfhe/key_set.json")).key_set_id !== deployment.keySetId) throw Error("Wrong Diana TFHE key set");
const ensureWindow = serviceWindow(role, deployment, signerFile, role === "coprocessor" ? keyDir + "/coprocessor.mldsa.seed" : keyDir + "/" + role + "/mldsa.seed");
await ensureWindow();
connection.wallet = { ...wallet, async writeContract(call) {
  await ensureWindow();
  if (role === "coprocessor" && call.functionName === "postBatch") {
    // Simulate the exact signed leaves. Diana reserves gasLimit * maxFeePerGas before inclusion.
    const { gas: ceiling, ...signedBatch } = call;
    const estimate = await pub.estimateContractGas({ ...signedBatch, account });
    const cushioned = estimate * 12n / 10n + 5000n;
    const gas = cushioned < ceiling ? cushioned : ceiling;
    console.log(JSON.stringify({ stage: "batch gas", estimate: String(estimate), gas: String(gas), ceiling: String(ceiling) }));
    return wallet.writeContract({ ...call, gas });
  }
  return wallet.writeContract(call);
} };
const options = { network, deployment, connection };
let service;
if (role === "coprocessor") {
  // The evaluator signs synchronously between batchDigest returning and the bond lookup.
  let digestReadyAt;
  options.connection.pub = { ...pub,
    async readContract(call) {
      if (call.functionName === "coprocessorBond" && digestReadyAt !== undefined) {
        console.log(JSON.stringify({ stage: "batch signed", ms: Math.round(performance.now() - digestReadyAt) }));
        digestReadyAt = undefined;
      }
      const result = await pub.readContract(call);
      if (call.functionName === "batchDigest") digestReadyAt = performance.now();
      return result;
    },
    async getLogs(filter) {
      const events = await pub.getLogs(filter);
      if (filter.event?.name === "FheOp" && events.length) {
        console.log(JSON.stringify({ stage: "ops received", fromSeq: String(events[0].args.seq),
          toSeq: String(events.at(-1).args.seq), count: events.length }));
      }
      return events;
    },
  };
  // Existing encrypted balances depend on the original input ciphertexts.
  if (!fs.existsSync("/repo/.data/diana/coprocessor/state.json") || !fs.readdirSync("/repo/.data/diana/coprocessor/ct").length) {
    throw Error("Setup required · restore the Diana coprocessor checkpoint and ciphertext store");
  }
  service = await startCoprocessor({ ...options, port: 8701, batchEveryMs: 9000 });
} else {
  const index = Number(role.slice(-1));
  const peers = [0, 1, 2].filter(n => n !== index).map(n => `http://node${n}:${8710 + n}`);
  service = await startNode({ ...options, index, port: 8710 + index, peers, coprocessorUrl: "http://coprocessor:8701", pollMs: 15000 });
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, async () => { await service.close(); process.exit(0); });
