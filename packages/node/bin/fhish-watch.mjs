#!/usr/bin/env node
// fhish-watch: re-run every FHE operation Fhish settled and challenge any wrong result.
//
//   fhish-watch scan  [--network local|diana] [--coprocessor URL] [--challenge]
//   fhish-watch watch [--network local|diana] [--coprocessor URL] [--every 15]    (implies --challenge)
//
//   fhish-watch scan --public [--latest 3] [--inventory]   (read-only Diana archive)
//
// --challenge needs FHISH_WATCHER_KEY (an EVM key holding the challenge bond). Prints JSON reports.
import { publicReplay, scan } from "../src/watchtower.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const cmd = args[0];
const network = opt("--network", "local");
const coprocessorUrl = opt("--coprocessor", "http://127.0.0.1:8701");
if (!["scan", "watch"].includes(cmd)) {
  console.error("usage: fhish-watch scan|watch [--network local|diana] [--coprocessor URL] [--challenge] [--every SECONDS]");
  process.exit(2);
}
if (args.includes("--public")) {
  if (cmd !== "scan" || args.includes("--challenge") || args.includes("--coprocessor") || opt("--network","diana") !== "diana") {
    throw Error("Public replay reads final Diana batches from the public archive");
  }
  const report = await publicReplay(Number(opt("--latest","3")),args.includes("--inventory"));
  console.log(JSON.stringify(report,null,2));
  process.exit(report.mismatches.length || report.unavailable.length || report.archive?.missing.length ? 3 : 0);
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
