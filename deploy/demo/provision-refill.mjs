// Run inside the installed image on the VPS, with networking disabled.
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { openWallet, sealWallet } from "./wallet.mjs";

process.umask(0o077);
const dir = "/install", envPath = dir + "/.env", secrets = dir + "/refill-secrets";
const keyPath = secrets + "/wrapping-key";
const name = "FHISH_REFILL_SEALED";
const previous = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
const entries = previous.split(/\r?\n/).filter(line => line.startsWith(name + "="));
if (entries.length > 1) throw Error("Duplicate sealed-wallet entries");
let envelope = entries[0]?.slice(name.length + 1);
if (!entries.length) {
  fs.mkdirSync(secrets, { recursive: true, mode: 0o700 });
  // Exclusive creation prevents silent rotation if the environment was lost.
  const key = randomBytes(32);
  fs.writeFileSync(keyPath, key, { flag: "wx", mode: 0o400, flush: true });
  fs.chownSync(keyPath, 1000, 1000);
  envelope = sealWallet(key);
  key.fill(0);
  const tmp = envPath + ".refill-" + process.pid;
  fs.writeFileSync(tmp, previous + "\n" + name + "=" + envelope + "\n", { flag: "wx", mode: 0o600, flush: true });
  fs.renameSync(tmp, envPath);
}
fs.chmodSync(envPath, 0o600);
const actor = openWallet(fs.readFileSync(keyPath), envelope);
console.log(actor.account.address);
