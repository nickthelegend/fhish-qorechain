// MIT · Copyright (c) 2026 Nivesh Gajengi
import { startCoprocessor } from "../../src/coprocessor.mjs";
import { startNode } from "../../src/kms-node.mjs";
import { accountKeys } from "../../src/deploy.mjs";

process.once("message", async ({ role, ...options }) => {
  const keys = accountKeys("local");
  try {
    if (role === "coprocessor") await startCoprocessor({ ...options, privateKey: keys.coprocessor });
    else await startNode({ ...options, privateKey: keys[role] });
    process.send("ready");
  } catch (e) {
    console.error(e.shortMessage ?? e.message);
    process.exit(1);
  }
});
