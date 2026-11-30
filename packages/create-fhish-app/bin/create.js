#!/usr/bin/env node
import { createApp } from "../index.js";
try {
  const dest = await createApp(process.argv[2] ?? "fhish-app");
  console.log(`Created ${dest}\nInstall dependencies, run forge build, and follow README.md to deploy on Diana.`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
