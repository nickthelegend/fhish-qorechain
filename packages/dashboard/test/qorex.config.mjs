import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

export default defineConfig({
  testMatch: "qorex.spec.mjs",
  workers: 1,
  outputDir: path.join(os.tmpdir(), "fhish-qorex-results"),
  timeout: 120000,
  use: { baseURL: "http://127.0.0.1:5197", launchOptions: { executablePath: process.env.FHISH_CHROMIUM } },
  webServer: {
    command: "node qorex-stack.mjs",
    url: "http://127.0.0.1:5197",
    timeout: 120000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
  },
});
