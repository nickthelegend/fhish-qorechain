// MIT · Copyright (c) 2026 Nivesh Gajengi
// Server-side sealed inputs for the demo counterparties, under the same pinned scheme the browser uses.
import { createRequire } from "node:module";
const deps = createRequire(new URL("../../packages/node/package.json", import.meta.url));
const { encodeAbiParameters, hexToBytes, keccak256, parseAbiParameters } = deps("viem");
const wasm = deps("node-tfhe");
export const inputProofScheme = "fhish-tfhe-zkv2-1";
const fields = parseAbiParameters("string,uint256,address,address,address,uint8");
const LIMIT = 1n << 30n;

export function inputProofDomain({ chainId, executor, user, app, ty }) {
  return keccak256(encodeAbiParameters(fields, [inputProofScheme, BigInt(chainId), executor, user, app, ty]));
}

export async function inputSealer(relayer, dep) {
  if (dep.inputProofScheme !== inputProofScheme) throw Error("Unexpected input proof scheme");
  const get = async path => {
    const r = await fetch(relayer + path, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error("Relayer " + path + " unavailable (" + r.status + ")");
    return new Uint8Array(await r.arrayBuffer());
  };
  const key = await get("/keys/public"), crsBytes = await get("/keys/crs");
  if (keccak256(key) !== dep.inputKeyHash || keccak256(crsBytes) !== dep.inputCrsHash) throw Error("Input key or CRS differs from the deployment");
  return async function seal(value, user, app) {
    const ty = 5, pk = wasm.TfheCompactPublicKey.safe_deserialize(key, LIMIT), crs = wasm.CompactPkeCrs.safe_deserialize(crsBytes, LIMIT);
    let builder, list;
    try {
      builder = wasm.CompactCiphertextList.builder(pk);
      builder.push_u64(BigInt(value));
      list = builder.build_with_proof_packed(crs, hexToBytes(inputProofDomain({ chainId: dep.chainId, executor: dep.executor, user, app, ty })), wasm.ZkComputeLoad.Verify);
      const hex = "0x" + Buffer.from(list.safe_serialize(LIMIT)).toString("hex");
      const r = await fetch(relayer + "/input", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ ty, list: hex, user, app, scheme: inputProofScheme }) });
      const j = await r.json();
      if (!r.ok) throw Error("The relayer refused the input: " + j.error);
      return { handle: j.handle, proof: j.proof, ctDigest: j.ctDigest, bytes: (hex.length - 2) / 2 };
    } finally { list?.free(); builder?.free(); crs.free(); pk.free(); }
  };
}
