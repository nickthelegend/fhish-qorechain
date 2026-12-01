import { db } from "./pool.mjs";
import { keccak256, encodeFunctionData } from "./chain.mjs";
// Persist signed bytes before broadcast. A retry can only rebroadcast the same nonce and payload.
export async function submitOnce(actor, action, call) {
  const id = actor.account.address;
  let row = db.prepare("SELECT raw,hash FROM transactions WHERE address=? AND action=?").get(id, action);
  if (!row) {
    const gasPrice = await actor.pub.getGasPrice();
    if (gasPrice > 150000000000n || await actor.pub.getChainId() !== 9800) throw Error("Diana fee or chain check failed");
    const gas = (await actor.pub.estimateContractGas({...call,account:actor.account,gasPrice}))*12n/10n+5000n;
    if (gas > 2000000n) throw Error("Transaction exceeds demo gas allowance");
    const raw = await actor.account.signTransaction({to:call.address,data:encodeFunctionData(call),value:call.value ?? 0n,gas,gasPrice,type:"legacy",chainId:9800,nonce:await actor.pub.getTransactionCount({address:id,blockTag:"pending"})});
    row = { raw, hash: keccak256(raw) };
    db.prepare("INSERT INTO transactions VALUES(?,?,?,?)").run(id,action,raw,row.hash);
  }
  const existing = await actor.pub.getTransactionReceipt({hash:row.hash}).catch(()=>null);
  if (existing?.status === "success") return existing;
  if (existing) throw Error("Diana reverted transaction "+row.hash);
  if (!await actor.pub.getTransaction({hash:row.hash}).catch(()=>null)) {
    await actor.wallet.sendRawTransaction({serializedTransaction:row.raw});
  }
  const receipt = await actor.pub.waitForTransactionReceipt({hash:row.hash,timeout:65000});
  if (receipt.status !== "success") throw Error("Diana reverted transaction "+row.hash);
  return receipt;
}
