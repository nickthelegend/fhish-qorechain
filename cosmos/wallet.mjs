import { readSecret, mldsaKeys } from "../packages/node/src/lib.mjs";
import { privateKeyToAccount } from "viem/accounts";
import { ECDH } from "node:crypto";
import { evmToQor } from "@qorechain/sdk";

// Existing Fhish accounts may have registered an independently generated ML-DSA key.
export function loadAccount({ classicalKeyFile, pqcSeedFile }) {
  const privateKey = "0x" + readSecret(classicalKeyFile).replace(/^0x/, "");
  const evm = privateKeyToAccount(privateKey);
  const publicKey =
    "0x" +
    ECDH.convertKey(
      evm.publicKey.slice(2),
      "secp256k1",
      "hex",
      "hex",
      "compressed",
    );
  return {
    cosmos: evmToQor(evm.address),
    privateKey,
    publicKey,
    pqc: mldsaKeys(readSecret(pqcSeedFile)),
  };
}
