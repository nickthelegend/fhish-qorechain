// Run on the existing deployer host. A UTC day's seven unique VPS addresses receive one bank transaction.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { identity, nativeTx, evmToQor, grantUqor, slots } from "./chain.mjs";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { readSecret } from "../../packages/node/src/lib.mjs";
const { day, addresses } = JSON.parse(readFileSync(0,"utf8"));
assert.equal(day,new Date().toISOString().slice(0,10));
assert.equal(addresses.length,slots);
assert.equal(new Set(addresses.map(a=>a.toLowerCase())).size,slots);
const dest = addresses.map(address => evmToQor(address));
const dep = JSON.parse(readFileSync("deployments/diana.json"));
const actor = identity(accountKeys("diana").deployer, Buffer.from(readSecret(".data/diana/keys/accounts/deployer.mldsa.seed"),"hex"));
assert.equal(actor.account.address.toLowerCase(), dep.deployer.toLowerCase());
const messages = dest.map(toAddress=>({typeUrl:"/cosmos.bank.v1beta1.MsgSend",value:{fromAddress:actor.cosmos,toAddress,amount:[{denom:"uqor",amount:String(grantUqor)}]}}));
const settlementUqor = 300000, maxFee = 75000;
messages.push({typeUrl:"/cosmos.bank.v1beta1.MsgSend",value:{fromAddress:actor.cosmos,toAddress:evmToQor(dep.coprocessorAccount),amount:[{denom:"uqor",amount:String(settlementUqor)}]}});
assert.ok(slots * grantUqor + settlementUqor + maxFee <= 3000000);
const dir = ".data/demo-funding";
mkdirSync(dir,{recursive:true,mode:0o700});
// Reserve before broadcast. On interruption reconcile the memo and balances before operator recovery.
writeFileSync(dir+"/"+day+".json",JSON.stringify({day,addresses,maxFee,grantUqor,settlementUqor}),{flag:"wx",mode:0o600});
for (const address of addresses) assert.equal(await actor.pub.getBalance({address}),0n);
const tx = await nativeTx(actor,messages,{maxFee,memo:"Fhish demo accounts "+day});
writeFileSync(dir+"/"+day+".receipt",tx,{flag:"wx",mode:0o600});
console.log("Funded", slots, "Diana demo accounts",tx);
