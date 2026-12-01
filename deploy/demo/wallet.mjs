// MIT · Copyright (c) 2026 Nivesh Gajengi
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { identity } from "./chain.mjs";

const aad = Buffer.from("Fhish Diana demo refill v1");
export function sealWallet(key) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const material = randomBytes(64);
  try {
    const encrypted = Buffer.concat([cipher.update(material), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
  } finally { material.fill(0); }
}

export function openWallet(key, envelope) {
  const bytes = Buffer.from(envelope, "base64");
  if (bytes.length !== 92) throw Error("Invalid sealed refill key");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(aad);
  cipher.setAuthTag(bytes.subarray(12, 28));
  const material = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
  try { return identity("0x" + material.subarray(0, 32).toString("hex"), material.subarray(32)); }
  finally { material.fill(0); }
}
