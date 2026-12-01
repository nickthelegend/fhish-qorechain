import assert from "node:assert/strict";
import { db } from "./pool.mjs";
import { identity, registerSigner, nativeTx, openEvmWindowMsg, fetchEvmWindow, rest, wrapUnits, tokenAbi } from "./chain.mjs";
import { submitOnce } from "./transactions.mjs";

export async function prepareAccount(row, deployment) {
  if (row.lease || row.ready) return;
  const targets = [deployment.token, deployment.sealKeys, deployment.oracle].map(a => a.toLowerCase());
  const a = identity(row.signer, row.pq);
  assert.equal(a.account.address, row.address);
  await registerSigner(a);
  const inspect = () => fetchEvmWindow({rest,address:a.cosmos});
  const valid = w => w.live && w.remainingBlocks > 300n && w.remainingTxs >= 3n && w.allowedTargets.length===3 && targets.every(t=>w.allowedTargets.map(a=>a.toLowerCase()).includes(t));
  if (!valid(await inspect())) {
    await nativeTx(a,[openEvmWindowMsg({sender:a.cosmos,blocks:17280,maxTxs:4,maxValue:375000,allowedTargets:targets})]);
    assert.ok(valid(await inspect()));
  }
  await submitOnce(a,"wrap",{address:deployment.token,abi:tokenAbi,functionName:"wrap",value:BigInt(wrapUnits)*10n**12n});
  db.prepare("UPDATE accounts SET ready=1 WHERE address=? AND lease IS NULL").run(row.address);
}
