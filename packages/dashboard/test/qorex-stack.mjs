// Isolated chain and services for the QoreX fixture, which signs for Diana's EVM ID.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createQorexMock } from "@qorechain/qorex-wallet-mock";
import { startDevchain } from "../../devchain/src/server.mjs";
import { accountKeys, deploy } from "../../node/src/deploy.mjs";
import { startCoprocessor } from "../../node/src/coprocessor.mjs";
import { ROOT, NETWORKS, clients } from "../../node/src/lib.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "fhish-qorex-"));
let chain, coprocessor, vite;
async function close() {
  await vite?.close();
  await coprocessor?.close();
  await chain?.close();
  fs.rmSync(scratch, { recursive: true, force: true });
}
process.once("SIGTERM", () => close().then(() => process.exit(0)));
try {
  const keys = path.join(ROOT, ".data/local/keys");
  fs.symlinkSync(keys, path.join(scratch, "keys"));
  chain = await startDevchain({ port: 0, chainId: 9800 });
  const rpc = "http://127.0.0.1:" + chain.server.address().port;
  Object.assign(NETWORKS.local, { rpc, chainId: 9800 });
  const dep = await deploy("local", { writeManifest: false, keyDir: keys });
  const roles = accountKeys("local");
  const funder = clients("local", roles.deployer);
  const mock = createQorexMock();
  await funder.pub.waitForTransactionReceipt({
    hash: await funder.wallet.sendTransaction({
      to: mock.addresses().evm,
      value: 3n * 10n ** 18n,
    }),
  });
  coprocessor = await startCoprocessor({
    network: "local",
    privateKey: roles.coprocessor,
    deployment: dep,
    dataDir: scratch,
    port: 0,
  });
  const relayer = "http://127.0.0.1:" + coprocessor.port;
  const publicKeys = JSON.parse(fs.readFileSync(path.join(keys, "public.json")));
  vite = await createServer({
    root,
    cacheDir: path.join(scratch, "node_modules/.vite"),
    optimizeDeps: { entries: ["index.html", "docs/index.html"] },
    define: {
      "import.meta.env.VITE_FHISH_NETWORK": JSON.stringify("diana"),
      "import.meta.env.VITE_FHISH_RPC": JSON.stringify("/rpc"),
      "import.meta.env.VITE_FHISH_RELAYER": JSON.stringify("/relayer"),
    },
    plugins: [
      {
        name: "isolated-wallet-test-deployment",
        enforce: "pre",
        load(id) {
          if (id.endsWith("/generated/deployments.json"))
            return JSON.stringify({ deployments: { diana: dep }, public: { diana: publicKeys } });
        },
      },
    ],
    server: {
      host: "127.0.0.1",
      port: 5197,
      strictPort: true,
      proxy: {
        "/rpc": { target: rpc, rewrite: () => "/" },
        "/relayer": { target: relayer, rewrite: (p) => p.replace(/^\/relayer/, "") },
      },
    },
  });
  await vite.listen();
} catch (err) {
  await close();
  throw err;
}
