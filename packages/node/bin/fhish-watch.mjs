#!/usr/bin/env node
// fhish-watch: re-run every FHE operation Fhish settled and challenge any wrong result.
//
//   fhish-watch scan  [--network local|diana] [--coprocessor URL] [--challenge]
//   fhish-watch watch [--network local|diana] [--coprocessor URL] [--every 15]    (implies --challenge)
//
// --challenge needs FHISH_WATCHER_KEY (an EVM key holding the challenge bond). Prints JSON reports.
import { scan } from "../src/watchtower.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const cmd = args[0];
const network = opt("--network", "local");
const coprocessorUrl = opt("--coprocessor", "http://127.0.0.1:8701");
if (!["scan", "watch"].includes(cmd)) {
  console.error("usage: fhish-watch scan|watch [--network local|diana] [--coprocessor URL] [--challenge] [--every SECONDS]");
  process.exit(2);
}
const challenge = cmd === "watch" || args.includes("--challenge");
const privateKey = process.env.FHISH_WATCHER_KEY;
if (challenge && !privateKey) {
  console.error("Setup required: FHISH_WATCHER_KEY (an EVM key with the challenge bond) is needed to challenge");
  process.exit(1);
}
do {
  const r = await scan({ network, coprocessorUrl, challenge, privateKey });
  console.log(JSON.stringify(r, null, 1));
  if (cmd === "scan") process.exit(r.mismatches.length ? 3 : 0);
  await new Promise((s) => setTimeout(s, Number(opt("--every", 15)) * 1000));
} while (true);
