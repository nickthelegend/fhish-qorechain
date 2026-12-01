// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {compile, linkedBytecode} from "../compat/compile.mjs";
import {ROOT, clients} from "../../packages/node/src/lib.mjs";
import {accountKeys} from "../../packages/node/src/deploy.mjs";

const {encodeDeployData, keccak256} = createRequire(new URL("../../packages/node/package.json",import.meta.url))("viem");
const manifest = path.join(ROOT,"deployments/diana.json");
const readDeployment = () => JSON.parse(fs.readFileSync(manifest,"utf8"));
const rest = "https://api-testnet.qore.host";

async function run() {
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || (args.length === 1 && args[0] === "--verify"),"Usage: deploy-diana.mjs [--verify]");
  const verifyOnly = args.length === 1;
  const d = readDeployment(), artifacts = compile();
  const {pub} = clients("diana");
  assert.equal(await pub.getChainId(),9800);
  async function deploy(name,args,runtime) {
    const a = artifacts[name], bytecode = linkedBytecode(a,runtime);
    const data = encodeDeployData({abi:a.abi,bytecode,args});
    let hash = d.compat?.[name]?.hash;
    if (!hash) {
      assert.ok(!verifyOnly,"Missing creation transaction in deployments/diana.json for "+name);
      const {wallet,account} = clients("diana",accountKeys("diana").deployer);
      assert.equal(account.address.toLowerCase(),d.deployer.toLowerCase());
      const sender = JSON.parse(fs.readFileSync(path.join(ROOT,"deployments/diana-accounts.json"))).deployer.qor1;
      const journal = path.join(ROOT,".data/diana/compat-creation");
      fs.mkdirSync(journal,{recursive:true});
      const record = path.join(journal,name+".json");
      let tx;
      if (fs.existsSync(record)) {
        tx = JSON.parse(fs.readFileSync(record,"utf8"));
        assert.equal(tx.dataHash,keccak256(data),"Pending transaction uses different source or arguments");
      } else {
        const w = await fetch(rest+"/qorechain/pqc/v1/evm_window/"+sender).then(r=>r.json());
        assert.ok(w.live && !w.native_only && !w.allowed_targets?.length,"Deployer needs an active contract-creation window");
        const gasPrice = await pub.getGasPrice();
        assert.ok(gasPrice <= 150_000_000_000n,"Gas price exceeds deployment ceiling");
        const gas = await pub.estimateGas({account,data,gasPrice})*12n/10n + 5000n;
        assert.ok(gas <= 5_000_000n,"Gas estimate exceeds deployment ceiling");
        tx = {nonce:await pub.getTransactionCount({address:account.address,blockTag:"pending"}),gas:String(gas),gasPrice:String(gasPrice),dataHash:keccak256(data)};
        fs.writeFileSync(record,JSON.stringify(tx),{flag:"wx",mode:0o600});
      }
      const signed = await wallet.signTransaction({type:"legacy",gasPrice:BigInt(tx.gasPrice),gas:BigInt(tx.gas),nonce:tx.nonce,data});
      hash = keccak256(signed);
      const known = await pub.request({method:"eth_getTransactionByHash",params:[hash]});
      if (!known) assert.equal(await wallet.sendRawTransaction({serializedTransaction:signed}),hash);
    }
    const r = await pub.waitForTransactionReceipt({hash,timeout:120000});
    assert.equal(r.status,"success");
    const address = r.contractAddress;
    const tx = await pub.getTransaction({hash});
    assert.equal(tx.input,data);
    assert.equal(tx.from.toLowerCase(),d.deployer.toLowerCase());
    const code = await pub.getCode({address});
    const expected = Buffer.from(linkedBytecode(a,runtime,true).slice(2),"hex");
    const actual = Buffer.from(code.slice(2),"hex");
    // Runtime has two Solidity immutables. Validate the actual values and every occurrence.
    const embedded = new Set();
    for (const refs of Object.values(a.evm.deployedBytecode.immutableReferences)) {
      const {start,length} = refs[0];
      assert.equal(length,32);
      const word = actual.subarray(start,start+length);
      embedded.add("0x"+word.toString("hex"));
      for (const ref of refs) { assert.equal(ref.length,32); word.copy(expected,ref.start); }
    }
    if (name === "CompatRuntime") {
      assert.deepEqual(embedded,new Set([d.oracle,d.executor].map(x=>"0x"+x.slice(2).toLowerCase().padStart(64,"0"))));
      for (const fn of ["oracle","executor"]) assert.equal((await pub.readContract({abi:a.abi,address,functionName:fn})).toLowerCase(),d[fn].toLowerCase());
    } else {
      assert.equal(embedded.size,0);
      for (const [fn,v] of [["name",args[1]],["symbol",args[2]],["owner",args[0]]]) {
        assert.equal((await pub.readContract({abi:a.abi,address,functionName:fn})).toLowerCase(),v.toLowerCase());
      }
    }
    assert.ok(expected.equals(actual),"Deployed runtime differs from the locally compiled artifact");
    const q = new URLSearchParams({query:"ethereum_tx.ethereumTxHash='"+hash+"'"});
    const native = (await fetch(rest+"/cosmos/tx/v1beta1/txs?"+q).then(x=>x.json())).tx_responses?.[0];
    assert.ok(native && Number(native.code) === 0 && BigInt(native.height) === r.blockNumber,"Missing matching native receipt");
    return {address,hash,block:Number(r.blockNumber),gasUsed:String(r.gasUsed),runtimeCodeHash:keccak256(code),creationBytecodeHash:keccak256(bytecode),
      nativeHash:native.txhash,explorer:"https://explore.qore.network/tx/"+native.txhash,constructorArguments:args};
  }
  const router = await deploy("CompatRuntime",[d.oracle]);
  const token = await deploy("ERC7984MintableBurnable",[d.deployer,"Fhish compatibility token","cFHE",""],router.address);
  if (verifyOnly) {
    assert.deepEqual(router,d.compat.CompatRuntime);
    assert.deepEqual(token,d.compat.ERC7984MintableBurnable);
    console.log("Verified both creation receipts, deployed bytecode and manifest records",token.address);
    return;
  }
  const latest = readDeployment();
  assert.equal(latest.executor,d.executor);
  latest.compat = {...latest.compat,CompatRuntime:router,ERC7984MintableBurnable:token,
    openZeppelinRevision:"d9927bebaa0ac90717a13f0b4db3022346365afd",inputProofScheme:latest.inputProofScheme ?? "legacy"};
  const tmp = manifest+"."+process.pid+".tmp";
  fs.writeFileSync(tmp,JSON.stringify(latest,null,2)+"\n",{flag:"wx"});
  fs.renameSync(tmp,manifest);
  console.log("Verified ERC7984 deployment",token.address,token.explorer);
}
run().catch(err=>{
  console.error(String(err.shortMessage ?? err.message).replace(/(?:0x)?[a-fA-F0-9]{64,}/g,"[bytes]").slice(0,400));
  process.exitCode = 1;
});
