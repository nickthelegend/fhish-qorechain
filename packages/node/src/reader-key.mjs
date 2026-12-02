import { fetchMlkemPublicKey } from "@qorechain/qoreseal/network";
import { hexToBytes, keccak256 } from "viem";
import { getLogsChunked } from "./lib.mjs";

async function nativeKey(network, user, expectedHash) {
  if (network !== "diana") return null;
  try {
    const bytes = await fetchMlkemPublicKey({
      rest: "https://api-testnet.qore.host", address: user,
      fetch: url => fetch(url, { signal: AbortSignal.timeout(5000) }),
    });
    // A rotation must never redirect an outstanding delivery.
    return keccak256(bytes) === expectedHash ? bytes : null;
  } catch (error) {
    if (["KEM_KEY_NOT_REGISTERED", "KEM_REGISTRY_UNAVAILABLE", "NETWORK_UNAVAILABLE"].includes(error.code)) return null;
    throw error;
  }
}

/** Resolve both halves of the recipient bound to this mined UserDecryptionRequested event. */
export async function readerSealKey({ network, pub, dep, registryAbi, request }) {
  const { user, kemKeyHash } = request.args;
  const block = request.blockNumber;
  const [native, binding] = await Promise.all([
    nativeKey(network, user, kemKeyHash),
    // Some providers prune historical state but still serve the registration events.
    pub.readContract({ address: dep.sealKeys, abi: registryAbi, functionName: "keys", args: [user], blockNumber: block }).catch(() => null),
  ]);
  const earlierBinding = binding && binding[0] === kemKeyHash && binding[3] > 0n && binding[3] < block;
  if (earlierBinding && native) {
    return { source: "native", recipient: { mlkemPublicKey: native, x25519PublicKey: hexToBytes(binding[1]) } };
  }

  const events = await getLogsChunked(pub, {
    address: dep.sealKeys, event: registryAbi.find(e => e.name === "SealKeyRegistered"), args: { account: user },
    fromBlock: earlierBinding ? binding[3] : BigInt(dep.deployedAt), toBlock: earlierBinding ? binding[3] : block,
  });
  // State at the end of the block can include a rebind after the request, including one
  // that keeps the ML-KEM key and changes X25519. Use the last preceding binding.
  const entry = events.findLast(e => e.blockNumber < block || (e.blockNumber === block && e.logIndex < request.logIndex));
  if (!entry || keccak256(entry.args.mlkemPublicKey) !== kemKeyHash) throw Error("Missing request-time seal key for " + user);
  return {
    source: native ? "native" : "SealKeyRegistry",
    recipient: { mlkemPublicKey: native ?? hexToBytes(entry.args.mlkemPublicKey), x25519PublicKey: hexToBytes(entry.args.x25519PublicKey) },
  };
}
