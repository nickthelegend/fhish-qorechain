import { toHex } from "viem";

export function encryptWith(wasm, key, value) {
  const boolean = typeof value === "boolean";
  if (!boolean && (typeof value !== "bigint" || value < 0n || value >= 1n << 64n)) {
    throw new RangeError("Use a boolean or a bigint in the uint64 range");
  }
  const limit = 1n << 30n;
  const pk = wasm.TfheCompactPublicKey.safe_deserialize(key, limit);
  let builder, list;
  try {
    builder = wasm.CompactCiphertextList.builder(pk);
    if (boolean) builder.push_boolean(value);
    else builder.push_u64(value);
    list = builder.build();
    return toHex(list.safe_serialize(limit));
  } finally {
    list?.free();
    builder?.free();
    pk.free();
  }
}
