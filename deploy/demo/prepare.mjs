import assert from "node:assert/strict";
import { db, manifest, inventory, today } from "./pool.mjs";
import { identity, nativeTx, msg, nativeChain, signProofOfPossession, hexToBytes, openEvmWindowMsg,
  fetchEvmWindow, fetchPqcStatus, isRegisteredPqcKey, rest, wrapUnits, tokenAbi } from "./chain.mjs";
import { submitOnce } from "./transactions.mjs";
if (process.argv[2] === "inventory") {
  console.log(JSON.stringify({day:today(),addresses:inventory()}));
} else {
  const d = manifest(), targets = [d.token,d.sealKeys,d.oracle].map(a=>a.toLowerCase());
  for (const row of db.prepare("SELECT * FROM accounts WHERE lease IS NULL ORDER BY day,slot").all()) {
    const a = identity(row.signer,row.pq);
    if (await a.pub.getBalance({address:a.account.address}) === 0n) continue;
    const claim = db.prepare("UPDATE accounts SET ready=0 WHERE address=? AND lease IS NULL").run(row.address);
    if (!claim.changes) continue;
    const query = () => fetchPqcStatus({rest,address:a.cosmos});
    let status = await query();
    if (!status.registered) {
      const register = msg.pqc.registerPqcKeyV2({sender:a.cosmos,publicKey:a.pqc.publicKey,algorithmId:1,keyType:"hybrid",
        ecdsaPubkey:hexToBytes(a.publicKey),proofOfPossession:signProofOfPossession({chainId:nativeChain,account:a.cosmos,keypair:a.pqc})});
      await nativeTx(a,[register],{classical:true});
      status = await query();
    }
    assert.ok(status.possessionProven && isRegisteredPqcKey(status,a.pqc.publicKey));
    const inspect = () => fetchEvmWindow({rest,address:a.cosmos});
    const valid = w => w.live && w.remainingBlocks > 300n && w.remainingTxs >= 3n && w.allowedTargets.length===3 && targets.every(t=>w.allowedTargets.map(a=>a.toLowerCase()).includes(t));
    if (!valid(await inspect())) {
      await nativeTx(a,[openEvmWindowMsg({sender:a.cosmos,blocks:17280,maxTxs:4,maxValue:375000,allowedTargets:targets})]);
      assert.ok(valid(await inspect()));
    }
    await submitOnce(a,"wrap",{address:d.token,abi:tokenAbi,functionName:"wrap",value:BigInt(wrapUnits)*10n**12n});
    db.prepare("UPDATE accounts SET ready=1 WHERE address=? AND lease IS NULL").run(row.address);
    console.log("Ready",row.address);
  }
}
