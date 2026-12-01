// Diana requires a hybrid-signed Cosmos window before each role can write to its EVM contracts.
import { fetchEvmWindow, openEvmWindowMsg } from "@qorechain/sdk";
import { connectNative } from "./transport.mjs";
import { loadAccount } from "./wallet.mjs";

export function serviceWindow(role, deployment, signerFile, seedFile) {
  const account = loadAccount({classicalKeyFile:signerFile, pqcSeedFile:seedFile});
  const allowedTargets = (role === "coprocessor" ? [deployment.settlement] : [deployment.oracle, deployment.settlement]).map(a => a.toLowerCase());
  const rest = "https://api-testnet.qore.host";
  const inspect = () => fetchEvmWindow({ rest, address:account.cosmos });
  const ready = w => w.live && w.remainingBlocks > 20n && w.remainingTxs > 0n && w.remainingValue >= 400000n &&
    w.allowedTargets.length === allowedTargets.length && allowedTargets.every(a => w.allowedTargets.some(b => b.toLowerCase() === a));
  let pending;
  async function renew() {
    if (ready(await inspect())) return;
    const transport = await connectNative({ rest, rpc:"https://rpc-testnet.qore.host", chainId:"qorechain-diana", account, signBytesVersion:"v2", simulationGas:500000 });
    try {
      const tx = await transport.transact([openEvmWindowMsg({ sender:account.cosmos, blocks:17280, maxTxs:64, maxValue:5000000, allowedTargets })]);
      if (tx.code || !ready(await inspect())) throw Error("Scoped service signing window failed read-back");
      console.log(JSON.stringify({role, scopedWindow:tx.transactionHash}));
    } finally { transport.close(); }
  }
  return () => pending ??= renew().finally(() => { pending = undefined; });
}
