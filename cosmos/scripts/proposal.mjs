// Emit the complete store-only governance proposal using the compiled bytes and Diana's current parameters.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const rest = "https://api-testnet.qore.host";
async function query(path) {
  const response = await fetch(rest + path);
  if (!response.ok) throw new Error(path + ": " + response.status);
  return response.json();
}
const [gov, deposit, wasmParams, breaker] = await Promise.all([
  query("/cosmos/auth/v1beta1/module_accounts/gov"),
  query("/cosmos/gov/v1/params/deposit"),
  query("/cosmwasm/wasm/v1/codes/params"),
  query("/cosmos/circuit/v1/disable_list"),
]);
const authority = gov.account.base_account.address;
const store = "/cosmwasm.wasm.v1.MsgStoreCode";
if (
  wasmParams.params.code_upload_access.permission !== "Nobody" ||
  !breaker.disabled_list.includes(store)
) {
  throw new Error("Diana upload policy changed. Review the proposal messages.");
}
const bytes = readFileSync(
  new URL("../artifacts/fhish_native.wasm", import.meta.url),
);
const sha = createHash("sha256").update(bytes).digest("hex");
const messages = [
  {
    "@type": "/cosmos.circuit.v1.MsgResetCircuitBreaker",
    authority,
    msg_type_urls: [store],
  },
  {
    "@type": store,
    sender: authority,
    wasm_byte_code: gzipSync(bytes, { level: 9 }).toString("base64"),
    instantiate_permission: { permission: "Everybody", addresses: [] },
  },
  {
    "@type": "/cosmos.circuit.v1.MsgTripCircuitBreaker",
    authority,
    msg_type_urls: [store],
  },
];
console.log(
  JSON.stringify(
    {
      messages,
      metadata: "",
      deposit: deposit.params.min_deposit
        .map((c) => c.amount + c.denom)
        .join(","),
      title: "Store Fhish Native encrypted payment contracts on Diana",
      summary:
        "Store Fhish Native 0.1.0 for permissionless instantiation of settlement, oracle and token roles. Uncompressed Wasm SHA-256 " +
        sha +
        ". Rebuild with cosmos/scripts/build-wasm.sh and the pinned Cargo.lock. Restore the MsgStoreCode circuit breaker in the same proposal.",
      expedited: false,
    },
    null,
    2,
  ),
);
