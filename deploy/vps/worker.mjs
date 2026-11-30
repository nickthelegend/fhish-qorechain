import fs from "node:fs";
import { clients, loadDeployment } from "../../packages/node/src/lib.mjs";
import { startCoprocessor } from "../../packages/node/src/coprocessor.mjs";
import { startNode } from "../../packages/node/src/kms-node.mjs";

const role = process.env.FHISH_ROLE;
if (!/^(coprocessor|node[012])$/.test(role ?? "")) throw Error("Unknown Fhish service role");
const network = "diana";
const deployment = loadDeployment(network);
const privateKey = process.env.FHISH_SIGNER_KEY;
if (!privateKey) throw Error("Setup required · missing service signer");
const { pub, account } = clients(network, privateKey);
if (await pub.getChainId() !== deployment.chainId || account.address.toLowerCase() !== deployment.roles[role].toLowerCase()) {
  throw Error("Setup required · check the Diana RPC and service signer");
}
const options = { network, deployment, privateKey };
let service;
if (role === "coprocessor") {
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
