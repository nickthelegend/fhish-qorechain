import { encodeAbiParameters, keccak256, parseAbiParameters } from "viem";
import { abi } from "../lib.mjs";
import { events } from "./index.mjs";

/// A witness must use its own trusted source RPC. Never sign caller-supplied event fields.
export async function relayBridge({ source, destination, endpoint, tx, witness, confirmations }) {
  const [chain, peerChain, peer] = await Promise.all([source.getChainId(), endpoint.read("peerChain"), endpoint.read("peer")]);
  if (BigInt(chain) !== peerChain) throw new Error("wrong source chain");
  const receipt = await source.getTransactionReceipt({ hash: tx });
  if (receipt.status !== "success") throw new Error("source transaction failed");
  const canonical = await source.getBlock({ blockNumber: receipt.blockNumber });
  const head = confirmations === undefined
    ? (await source.getBlock({ blockTag: "finalized" })).number
    : await source.getBlockNumber() - BigInt(confirmations);
  if (confirmations !== undefined && (!Number.isSafeInteger(confirmations) || confirmations < 1)) throw new Error("positive confirmation depth required");
  if (head < receipt.blockNumber || canonical.hash !== receipt.blockHash) throw new Error("source event not final");
  const [event, extra] = events(receipt, "BridgeEndpoint", peer, "Outbound");
  if (!event || extra || event.destination.toLowerCase() !== destination.toLowerCase()) throw new Error("wrong route or ambiguous event");
  const route = await source.readContract({ address: peer, abi: abi("BridgeEndpoint"), functionName: "peerChain" });
  if (route !== event.destinationChain) throw new Error("wrong destination chain");
  const args = [event.nonce, event.recipient, event.units];
  const digest = keccak256(encodeAbiParameters(
    parseAbiParameters("string, uint256, address, uint256, address, uint256, address, uint64"),
    ["FHISH_BRIDGE_V1", peerChain, peer, event.destinationChain, event.destination, ...args],
  ));
  if (digest !== await endpoint.read("messageDigest", args)) throw new Error("destination domain mismatch");
  return endpoint.write("deliver", [...args, witness.publicKey, await witness.sign(digest)]);
}
