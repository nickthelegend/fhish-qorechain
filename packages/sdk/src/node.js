import * as wasm from "node-tfhe";
import { encryptWith } from "./encrypt.js";
export * from "./client.js";
export async function encrypt(publicKey, value, proofParameters) { return encryptWith(wasm, publicKey, value, proofParameters); }
