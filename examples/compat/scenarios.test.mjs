// MIT · Copyright (c) 2026 Nivesh Gajengi
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { compile, linkedBytecode } from "./compile.mjs";
import { proveInBrowser } from "./browser.mjs";
import { setup } from "../../packages/node/src/setup.mjs";
import { ROOT } from "../../packages/node/src/lib.mjs";
import { stack } from "../../packages/node/test/production/stack-fixture.mjs";
import { encrypt, fetchProofKeys, fetchPublicKey, attestInput, verifyInput, mined, userDecrypt } from "../../packages/sdk/src/node.js";

const {encodeAbiParameters,parseAbiParameters} = createRequire(new URL("../../packages/sdk/package.json",import.meta.url))("viem");
const ids = id => encodeAbiParameters(parseAbiParameters("uint256"),[id]);

const legacy = process.env.FHISH_COMPAT_LEGACY === "1";
test("upstream applications on the "+(legacy ? "legacy" : "proof-enabled")+" devchain", async t => {
  const artifacts = compile();
  fs.mkdirSync(path.join(ROOT,".data"), {recursive:true,mode:0o700});
  const dataRoot = fs.mkdtempSync(path.join(ROOT,".data/compat-"));
  const cleanup = [];
  t.after(async () => {
    try { for (const stop of cleanup.reverse()) await stop(); }
    finally { fs.rmSync(dataRoot,{recursive:true,force:true}); }
  });
  const keyDir = path.join(legacy ? path.join(ROOT,".data") : dataRoot,"local/keys");
  if (!legacy) {
    const epoch = setup("local",{dataRoot});
    assert.equal(epoch.tfhe.input_proof,"fhish-tfhe-zkv2-1","Set FHISH_ENGINE to the proof-enabled release binary");
  }
  const s = await stack({after:fn=>cleanup.push(fn)},{keyDir});
  assert.equal(s.dep.inputProofScheme,legacy ? "legacy" : "fhish-tfhe-zkv2-1");
  const {pub,dep,relayer} = s;
  const {wallet:alice,account:{address:A}} = s.users.alice;
  const {wallet:bob,account:{address:B}} = s.users.bob;
  const miner = setInterval(()=>s.mine(1).catch(()=>{}),600);
  cleanup.push(()=>clearInterval(miner));
  let runtime;
  const deploy = async (name,args=[]) => {
    const art = artifacts[name];
    const receipt = await mined(pub,await alice.deployContract({abi:art.abi,bytecode:linkedBytecode(art,runtime),args,gas:12_000_000n}));
    const address = receipt.contractAddress;
    const call = (functionName,args=[]) => ({address,abi:art.abi,functionName,args});
    return {address,read:(fn,args)=>pub.readContract(call(fn,args)),
      write:async (fn,args=[],wallet=alice)=>mined(pub,await wallet.writeContract({...call(fn,args),gas:18_000_000n})),
      simulate:(fn,args,wallet=alice)=>pub.simulateContract({...call(fn,args),account:wallet.account})};
  };
  const router = await deploy("CompatRuntime",[dep.oracle]);
  runtime = router.address;
  const {publicKey:pk,crsBytes} = legacy ? {publicKey:await fetchPublicKey(relayer)} : await fetchProofKeys(relayer,dep);
  function context(user, app, ty=5) { return {chainId:dep.chainId,executor:dep.executor,user,app,ty}; }
  async function prove(app,value,user=A) {
    const ctx = context(user,app,typeof value === "boolean" ? 0 : 5);
    const list = await encrypt(pk,value,crsBytes && {crsBytes,context:ctx});
    const att = await attestInput(relayer,{...ctx,list});
    assert.ok(await verifyInput(pub,dep.executor,ctx,att));
    return [att.handle,att.proof];
  }
  async function open(handle, role="alice") {
    await s.settled();
    const {value} = await userDecrypt({pub,deployment:dep,relayer,handle,nodeUrls:s.nodeUrls,...s.users[role]});
    return value;
  }
  async function publicReceipt(handle) {
    const id = (await router.read("publicRequestPlusOne",[handle]))-1n;
    assert.ok(id >= 0n);
    const row = await s.waitFor("quorum receipt",async ()=>{
      const r = await s.read(dep.oracle,"FhishDecryptionOracle","receipts",[id]);
      return r[6] !== 0n && r;
    });
    assert.equal(row[0],handle);
    return {proof:ids(id),value:row[1]};
  }
  const counter = await deploy("ConfidentialCounter");
  const token = await deploy("SampleEncryptedToken");
  if (legacy) await t.test("Zama counter with legacy attestation",async ()=>{
    await counter.write("add",await prove(counter.address,7n));
    assert.equal(await open(await counter.read("count")),7n);
  });
  else await t.test("browser proof, verifier rejection and on-chain domain checks",async ()=>{
    const ctx = context(A,counter.address);
    const list = await proveInBrowser(relayer,ctx,7n,dep);
    const att = await attestInput(relayer,{...ctx,list});
    assert.ok(await verifyInput(pub,dep.executor,ctx,att));
    for (const changed of [{user:B},{app:token.address}]) {
      await assert.rejects(attestInput(relayer,{...ctx,...changed,list}),/HTTP 400/);
    }
    await assert.rejects(attestInput(relayer,{...ctx,list:await encrypt(pk,7n)}),/HTTP 400/);
    await assert.rejects(attestInput(relayer,{...ctx,ty:0,list}),/HTTP 400/);
    const args = [att.handle,att.proof];
    await assert.rejects(counter.simulate("add",[att.handle,"0x"]));
    await assert.rejects(counter.simulate("add",args,bob));
    await assert.rejects(token.simulate("mint",args));
    await counter.write("add",args);
    assert.equal(await open(await counter.read("count")),7n);
  });
  await t.test("Zama token mint and public decryption",async ()=>{
    await token.write("mint",await prove(token.address,13n));
    const h = await token.read("balanceHandle",[A]);
    assert.equal(await open(h),13n);
    await token.write("allowBalanceForPublicDecrypt",[A]);
    const r = await publicReceipt(h);
    assert.equal(r.value,13n);
    await token.write("verifyPublicDecrypt",[[h],ids(13n),r.proof]);
    await assert.rejects(token.simulate("verifyPublicDecrypt",[[h],ids(14n),r.proof]));
  });
  await t.test("Fhenix mint, encrypted transfer and shared vault deposit",async ()=>{
    const coin = await deploy("FHERC20_Harness",["Credit","CRED",6,""]);
    const vault = await deploy("MockFHERC20Vault",[coin.address]);
    await coin.write("mint",[A,20n]);
    await coin.write("confidentialTransfer",[B,...await prove(coin.address,8n)]);
    assert.equal(await open(await coin.read("confidentialBalanceOf",[B]),"bob"),8n);
    await coin.write("setOperator",[vault.address,(1n<<48n)-1n]);
    await vault.write("deposit",await prove(vault.address,3n));
    assert.equal(await open(await coin.read("confidentialBalanceOf",[A])),9n);
    assert.notEqual(BigInt(await vault.read("balances",[A])),0n);
  });
  await t.test("OpenZeppelin ERC7984 transfer and burn",async ()=>{
    const coin = await deploy("ERC7984MintableBurnable",[A,"Compatibility token","cUNIT",""]);
    await coin.write("mint",[A,...await prove(coin.address,30n)]);
    await coin.write("confidentialTransfer",[B,...await prove(coin.address,8n)]);
    await coin.write("burn",[A,...await prove(coin.address,2n)]);
    assert.equal(await open(await coin.read("confidentialBalanceOf",[A])),20n);
    assert.equal(await open(await coin.read("confidentialBalanceOf",[B]),"bob"),8n);
  });
  await t.test("OpenZeppelin wrapper releases underlying against a settled receipt",async ()=>{
    const asset = await deploy("ExampleAsset");
    const wrapper = await deploy("CompatWrapper",[asset.address]);
    await asset.write("approve",[wrapper.address,20n]);
    await wrapper.write("wrap",[A,20n]);
    assert.equal(await open(await wrapper.read("confidentialBalanceOf",[A])),20n);
    const tx = await wrapper.write("unwrap",[A,B,...await prove(wrapper.address,6n)]);
    const {parseEventLogs} = createRequire(new URL("../../packages/sdk/package.json",import.meta.url))("viem");
    const [event] = parseEventLogs({abi:artifacts.CompatWrapper.abi,logs:tx.logs,eventName:"UnwrapRequested"});
    const h = event.args.unwrapRequestId;
    const r = await publicReceipt(h);
    assert.equal(r.value,6n);
    await assert.rejects(wrapper.simulate("finalizeUnwrap",[h,7n,r.proof]));
    await wrapper.write("finalizeUnwrap",[h,6n,r.proof]);
    assert.equal(await asset.read("balanceOf",[B]),6n);
    assert.equal(await open(await wrapper.read("confidentialBalanceOf",[A])),14n);
  });
});
