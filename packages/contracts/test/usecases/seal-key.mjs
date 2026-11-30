// Return only the public recipient keys for a real QoreSeal identity.
import { createRequire } from "node:module";
const requireNode = createRequire(new URL("../../../node/package.json", import.meta.url));
const { generateSealKeys } = await import(requireNode.resolve("@qorechain/qoreseal"));
const { mlkemPublicKey, x25519PublicKey } = generateSealKeys();
process.stdout.write("0x" + Buffer.concat([mlkemPublicKey, x25519PublicKey]).toString("hex"));
