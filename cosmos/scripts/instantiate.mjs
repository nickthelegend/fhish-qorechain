// Instantiate a stored Fhish Native code. Arguments are a broadcaster config, code ID
// and the existing Fhish public key manifest for the network.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { connectNative } from "../transport.mjs";
import { loadAccount } from "../wallet.mjs";

const [configPath, code, publicManifest] = process.argv.slice(2);
if (!configPath || !/^[1-9][0-9]*$/.test(code) || !publicManifest) {
  throw new Error(
    "Usage: node cosmos/scripts/instantiate.mjs config.json CODE_ID public.json",
  );
}
const config = JSON.parse(fs.readFileSync(configPath));
const keys = JSON.parse(fs.readFileSync(publicManifest));
const b64 = (hex) => {
  const raw = hex.replace(/^0x/, "");
  if (!/^[0-9a-f]{5184}$/i.test(raw))
    throw new Error("Invalid ML-DSA-87 public key");
  return Buffer.from(raw, "hex").toString("base64");
};
const keySet = keys.keySetId.replace(/^0x/, "");
const signer = b64(keys.coprocessor.mldsaPublicKey);
const members = [...keys.nodes]
  .sort((a, b) => a.index - b.index)
  .map((n) => b64(n.mldsaPublicKey));
if (
  members.length !== 3 ||
  new Set(members).size !== 3 ||
  !/^[0-9a-f]{64}$/.test(keySet)
)
  throw new Error("Invalid public key manifest");
const info = await fetch(
  config.rest.replace(/\/$/, "") + "/cosmwasm/wasm/v1/code/" + code,
);
if (!info.ok) throw new Error("Cannot read code ID " + code);
const blob = fs.readFileSync(
  new URL("../artifacts/fhish_native.wasm", import.meta.url),
);
if (
  (await info.json()).code_info.data_hash.toLowerCase() !==
  createHash("sha256").update(blob).digest("hex")
) {
  throw new Error("Stored code checksum differs from the local artifact");
}
const account = loadAccount(config);
const chain = await connectNative({ ...config, account });
async function instantiate(role, opts) {
  const receipt = await chain.transact([
    {
      typeUrl: "/cosmwasm.wasm.v1.MsgInstantiateContract",
      value: {
        sender: account.cosmos,
        codeId: BigInt(code),
        label: "fhish-" + role,
        msg: Buffer.from(JSON.stringify({ [role]: opts })),
        funds: [],
      },
    },
  ]);
  const contract = receipt.events
    .filter((e) => e.type === "instantiate")
    .flatMap((e) => e.attributes)
    .find((a) => a.key === "_contract_address")?.value;
  if (!contract)
    throw new Error(
      "Inspect successful instantiate transaction " + receipt.transactionHash,
    );
  console.log(JSON.stringify({ role, contract, tx: receipt.transactionHash }));
  return contract;
}
try {
  const settlement = await instantiate("settlement", {
    signer,
    key_set: keySet,
  });
  const oracle = await instantiate("oracle", { settlement, members });
  await instantiate("token", { oracle, denom: "uqor" });
} finally {
  chain.close();
}
