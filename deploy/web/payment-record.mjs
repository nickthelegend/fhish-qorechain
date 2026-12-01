// Include only the public addresses and transaction references required for the browser receipt check.
import fs from "node:fs";
import path from "node:path";
const [root, destination] = process.argv.slice(2);
const load = file => JSON.parse(fs.readFileSync(path.join(root, file)));
const {chainId, executor, oracle, token, roles} = load("deployments/diana-original.json");
const {transfer, bob, withdrawal} = load("docs/proof/diana-e2e.json").steps.find(s => s.step === "Pay");
const descriptor = {
  deployment: {chainId, executor, oracle, token, roles: {alice: roles.alice, bob: roles.bob}},
  pay: {transfer, bob: {tx: bob.tx, handle: bob.handle}, withdrawal: {
    settled: withdrawal.settled, receiptHash: withdrawal.receiptHash, units: withdrawal.units, signerBitmap: withdrawal.signerBitmap,
  }},
};
fs.writeFileSync(destination, JSON.stringify(descriptor));
