// MIT · Copyright (c) 2026 Nivesh Gajengi
// A node operator starts the stack. Each consumer loads only its installed packages.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setup } from "../packages/node/src/setup.mjs";
import { stack } from "../packages/node/test/production/stack-fixture.mjs";

const [scratch,...projects] = process.argv.slice(2);
const client = path.join(scratch,"consumer.mjs");
fs.writeFileSync(client, 'export {exampleSession} from "@fhish/sdk/foundry";');
const {exampleSession} = await import(pathToFileURL(client));
const cleanup = [];
let tick;
try {
  setup("local");
  const s = await stack({after:fn => cleanup.push(fn)});
  // The devchain normally mines only on transactions. Advance its challenge window between calls.
  let mining = false;
  tick = setInterval(async () => {
    if (mining) return;
    mining = true;
    try { await s.mine(1); } finally { mining = false; }
  }, 600);
  const results = {}, failures = [];
  for (const name of projects) {
    try {
      const root = path.join(scratch,name);
      const ctx = await exampleSession({pub:s.pub,users:[s.users.alice,s.users.bob],deployment:s.dep,
        relayer:s.relayer,nodeUrls:s.nodeUrls,out:path.join(root,"out")});
      const {run} = await import(pathToFileURL(path.join(root,"run.mjs")));
      const value = await run(ctx);
      results[name] = {value,transactions:ctx.transactions};
      console.log("PASS",name,JSON.stringify(value),ctx.transactions.length,"application transactions");
    } catch (error) {
      failures.push(name);
      const reason = error.shortMessage ?? error.message;
      console.error("FAIL",name,reason.replace(/(?:0x)?[0-9a-f]{128,}/gi,"[bytes]").slice(0,900));
    }
    if (process.env.FHISH_EXAMPLE_PROOF) fs.writeFileSync(process.env.FHISH_EXAMPLE_PROOF,JSON.stringify({chainId:s.dep.chainId,results,failures},null,2)+"\n");
  }
  if (failures.length) throw new Error("Failed examples: "+failures.join(", "));
} catch (error) {
  console.error((error.shortMessage ?? error.message).replace(/(?:0x)?[0-9a-f]{128,}/gi,"[bytes]").slice(0,1500));
  process.exitCode = 1;
} finally {
  clearInterval(tick);
  for (const fn of cleanup.reverse()) await fn();
}
