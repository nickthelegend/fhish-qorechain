import { inputProofDomain } from "./input-domain.js";
import { hexToBytes, toHex } from "viem";

export function encryptWith(wasm, key, value, proofParameters) {
  const boolean = typeof value === "boolean";
  if (!boolean && (typeof value !== "bigint" || value < 0n || value >= 1n << 64n)) {
    throw new RangeError("Use a boolean or a bigint in the uint64 range");
  }
  const limit = 1n << 30n;
  const pk = wasm.TfheCompactPublicKey.safe_deserialize(key, limit);
  let builder, list, crs;
  try {
    builder = wasm.CompactCiphertextList.builder(pk);
    if (boolean) builder.push_boolean(value);
    else builder.push_u64(value);
    if (proofParameters) {
      const {context, crsBytes} = proofParameters;
      if ((boolean ? 0 : 5) !== context.ty) throw new TypeError("Encrypted value and proof type differ");
      const metadata = hexToBytes(inputProofDomain(context));
      crs = wasm.CompactPkeCrs.safe_deserialize(crsBytes, limit);
      list = builder.build_with_proof_packed(crs, metadata, wasm.ZkComputeLoad.Verify);
    } else {
      list = builder.build();
    }
    return toHex(list.safe_serialize(limit));
  } finally {
    list?.free();
    builder?.free();
    crs?.free();
    pk.free();
  }
}
