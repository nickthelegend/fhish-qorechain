// FFI helper for forge tests: real ML-DSA-87 (FIPS 204) via the official @qorechain/pqc library.
//   pk <seedHex>                -> abi.encode(bytes publicKey)
//   sign <seedHex> <digestHex>  -> abi.encode(bytes signature) over the 32 digest bytes
//   verify <pk> <sig> <msg>     -> abi.encode(bool)
// Seeds are test-only (32 bytes from a uint256); keys never leave the test process.
import { mldsa87 } from "@qorechain/pqc";
const [, , cmd, ...a] = process.argv;
const bytes = (h) => Uint8Array.from(Buffer.from(h.replace(/^0x/, ""), "hex"));
const hex = (u) => Buffer.from(u).toString("hex");
const word = (n) => n.toString(16).padStart(64, "0");
const encBytes = (u) => "0x" + word(32) + word(u.length) + hex(u).padEnd(Math.ceil(u.length / 32) * 64, "0");
const keys = (seedHex) => mldsa87.keygen(bytes(seedHex.replace(/^0x/, "").padStart(64, "0")));
if (cmd === "pk") process.stdout.write(encBytes(keys(a[0]).publicKey));
else if (cmd === "sign") process.stdout.write(encBytes(mldsa87.sign(keys(a[0]).secretKey, bytes(a[1]))));
else if (cmd === "verify") process.stdout.write("0x" + word(mldsa87.verify(bytes(a[0]), bytes(a[2]), bytes(a[1])) ? 1 : 0));
else { console.error("usage: pk|sign|verify"); process.exit(2); }
