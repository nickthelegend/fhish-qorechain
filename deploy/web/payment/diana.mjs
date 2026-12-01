export const pinnedInputScheme = "fhish-tfhe-zkv2-1";
export const provenInputLabel = "input proof: tfhe-rs compact-PKE (pairing, classical)";
export const legacyInputLabel = "input proof: legacy ciphertext attestation only";

export function admitsInput(body) {
  return body?.scheme === pinnedInputScheme;
}

const rpc = "https://evm-testnet.qore.host";

async function read(method, params = []) {
  const response = await fetch(rpc, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new Error("Diana RPC unavailable");
  const { result } = await response.json();
  if (result == null) throw new Error("Diana did not return a result");
  return result;
}

export async function network(chainId) {
  const [id, block] = await Promise.all([read("eth_chainId"), read("eth_blockNumber")]);
  if (Number(id) !== chainId || !/^0x[0-9a-f]+$/i.test(block)) throw new Error("Unexpected Diana RPC response");
  return { network: "qorechain-diana", chainId: Number(id), block: Number(block) };
}

async function event(hash, target, emitter, topic) {
  const receipt = await read("eth_getTransactionReceipt", [hash]);
  const log = receipt.logs?.find(l => l.address.toLowerCase() === emitter && l.topics[0] === topic);
  if (receipt.status !== "0x1" || receipt.transactionHash !== hash || receipt.to?.toLowerCase() !== target || !log) {
    throw new Error("Receipt does not match the recorded payment");
  }
  return { transaction: hash, block: Number(receipt.blockNumber), log, logs: receipt.logs };
}

export async function payment(deployment, pay) {
  const { oracle, roles } = deployment;
  const token = deployment.legacyToken ?? deployment.token;
  const [chain, sent, opened, withdrawal, transaction] = await Promise.all([
    network(deployment.chainId),
    event(pay.transfer, token, token, "0xa061fba70430e74d1d2a04dff914cab7a7505b510e0f6c9272a1f677de5f1c2e"),
    event(pay.bob.tx, oracle, oracle, "0x13be95411be58e326842702bb18db3c0c8f362e2d27161b92cade37a7852ee16"),
    event(pay.withdrawal.settled, oracle, oracle, "0x3088ca041a0ed8d6e410e48a44c8ec2f58423bd27df480db15ace2c27ee5343a"),
    read("eth_getTransactionByHash", [pay.transfer]),
  ]);
  const address = (topic) => "0x" + topic.slice(-40);
  const bob = roles.bob.toLowerCase();
  const input = sent.logs.find(l => l.address.toLowerCase() === deployment.executor &&
    l.topics[0] === "0x160df21efd3b8e4f7cfd5391059bab27fd85ed5c29243856a5d4c3538c694c4e" &&
    address(l.topics[3]) === token && BigInt("0x" + l.data.slice(2, 66)) === 7n);
  if (!input) throw new Error("Missing encrypted input in the transfer receipt");
  const words = withdrawal.log.data.slice(2).match(/.{64}/g);
  if (address(sent.log.topics[1]) !== roles.alice.toLowerCase() || address(sent.log.topics[2]) !== bob ||
      address(opened.log.topics[3]) !== bob || opened.log.topics[2] !== pay.bob.handle ||
      words?.length !== 5 || "0x" + words[4] !== pay.withdrawal.receiptHash ||
      BigInt("0x" + words[0]).toString() !== pay.withdrawal.units || BigInt("0x" + words[3]).toString() !== pay.withdrawal.signerBitmap) {
    throw new Error("Payment events disagree with the deployment record");
  }
  if (transaction.hash !== pay.transfer || transaction.to?.toLowerCase() !== token ||
      transaction.from?.toLowerCase() !== roles.alice.toLowerCase() || Number(transaction.blockNumber) !== sent.block) {
    throw new Error("Unexpected transfer calldata");
  }
  const before = sent.block - 1;
  const simulation = await read("eth_call", [{ from: transaction.from, to: token, data: transaction.input }, "0x" + before.toString(16)])
    .then(result => result === "0x" ? "accepted" : "unavailable", () => "unavailable");
  return { ...chain, transferReplay: { state: simulation, atBlock: before }, encryptedInput: { scheme:"legacy", inputProof:legacyInputLabel, sequence: Number(input.topics[1]), handle: input.topics[2], digest: "0x" + input.data.slice(66, 130) },
    transfer: { transaction: sent.transaction, block: sent.block, recipient: bob },
    privateReadRequest: { transaction: opened.transaction, block: opened.block, handle: opened.log.topics[2] },
    publicSettlement: { inputProof:legacyInputLabel, transaction: withdrawal.transaction, block: withdrawal.block, amountBaseUnits: pay.withdrawal.units,
      signerBitmap: pay.withdrawal.signerBitmap, receiptHash: pay.withdrawal.receiptHash } };
}
