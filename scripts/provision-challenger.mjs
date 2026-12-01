// One-time workstation setup. Only the public identity and mined transaction IDs leave this process.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { accountKeys } from "../packages/node/src/deploy.mjs";
import { loadDeployment, readSecret } from "../packages/node/src/lib.mjs";
import { authorizeChallenge, watcherIdentity } from "../packages/node/src/challenge-signer.mjs";
import { identity, bankSend, nativeTx, registerSigner } from "../deploy/demo/chain.mjs";

const repo = "nickthelegend/fhish-qorechain", name = "DIANA_CHALLENGER_KEY";
const dep = loadDeployment("diana");
assert.ok(!dep.automatedChallenger, "Dedicated watcher already provisioned");
const secrets = JSON.parse(execFileSync("gh", ["secret","list","-R",repo,"--json","name"]));
assert.ok(!secrets.some(s => s.name === name), "Refusing to replace a watcher secret");
const operator = identity(accountKeys("diana").deployer, Buffer.from(readSecret(".data/diana/keys/accounts/deployer.mldsa.seed"),"hex"));
assert.equal(operator.account.address, dep.deployer);
assert.equal(await operator.pub.getChainId(), 9800);
const fundingUqor = 800000;
assert.ok(await operator.pub.getBalance({address:dep.deployer}) > 900000n * 10n**12n);
const secret = randomBytes(64).toString("hex");
const watcher = watcherIdentity(secret);
execFileSync("gh", ["secret","set",name,"-R",repo], {input:secret,stdio:["pipe","ignore","inherit"]});
console.log(JSON.stringify({address:watcher.account.address, nativeAddress:watcher.cosmos, secretName:name}));
const fundingTx = await nativeTx(operator, [bankSend(operator.cosmos,watcher.cosmos,fundingUqor)],
  {memo:"Fhish dedicated challenge watcher",maxFee:50000});
console.log(JSON.stringify({fundingUqor,fundingTx}));
await registerSigner(watcher);
const windowTx = await authorizeChallenge(watcher, dep.settlement);
console.log(JSON.stringify({windowTx, balanceWei:String(await watcher.pub.getBalance({address:watcher.account.address}))}));
