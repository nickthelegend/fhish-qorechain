import init, * as wasm from "tfhe";
import { encryptWith } from "./encrypt.js";
export * from "./client.js";
let ready;
export async function encrypt(publicKey, value, proofParameters) {
  try { await (ready ??= init()); }
  catch (error) { ready = undefined; throw error; }
  return encryptWith(wasm, publicKey, value, proofParameters);
}
