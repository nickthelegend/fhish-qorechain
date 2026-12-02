// Read a Diana oracle request and report which registry supplies its ML-KEM key.
import { keccak256, parseEventLogs } from "viem";
import { abi, clients, loadDeployment } from "../src/lib.mjs";
import { readerSealKey } from "../src/reader-key.mjs";

const hash = process.argv[2];
if (!/^0x[0-9a-f]{64}$/i.test(hash ?? "")) throw Error("Usage: node packages/node/bin/lookup-reader-key.mjs <Diana EVM request transaction hash>");
const dep = loadDeployment("diana");
const { pub } = clients("diana");
if (await pub.getChainId() !== dep.chainId) throw Error("Unexpected EVM chain");
const receipt = await pub.getTransactionReceipt({ hash });
const requests = parseEventLogs({
  abi: abi("FhishDecryptionOracle"), eventName: "UserDecryptionRequested",
  logs: receipt.logs.filter(log => log.address.toLowerCase() === dep.oracle.toLowerCase()),
});
if (receipt.status !== "success" || !requests.length) throw Error("No successful Fhish private read in this transaction");
for (const request of requests) {
  const { source, recipient } = await readerSealKey({ network: "diana", pub, dep, request, registryAbi: abi("SealKeyRegistry") });
  console.log(JSON.stringify({
    request: String(request.args.id), reader: request.args.user, mlkemSource: source, mlkemKeccak256: keccak256(recipient.mlkemPublicKey),
    x25519Source: "SealKeyRegistry", x25519Keccak256: keccak256(recipient.x25519PublicKey),
  }));
}
