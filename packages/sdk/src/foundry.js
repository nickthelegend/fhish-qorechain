// Node entry point for scripts that deploy artifacts built by forge.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { parseAbi, parseEventLogs, zeroAddress, toHex } from "viem";
import { sealKeysFromSeed } from "@qorechain/qoreseal";
import { encrypt, fetchPublicKey, fetchProofKeys, inputProofScheme, attestInput, verifyInput, mined, openDelivery, userDecrypt, viemClients } from "./node.js";

const oracle = parseAbi(["event DecryptionRequested(uint256 indexed id,bytes32 indexed handle,address indexed requester,bytes4 callback)",
  "function receipts(uint256) view returns (bytes32,uint64,bytes32,uint64,uint64,uint256,uint64,bytes32)"]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function exampleSession({pub, users, deployment, relayer, nodeUrls, out = "out"}) {
  const chainId = await pub.getChainId();
  if (chainId !== deployment.chainId) throw new Error("Deployment and RPC chain IDs differ");
  const scheme = deployment.inputProofScheme ?? "legacy";
  if (scheme !== "legacy" && scheme !== inputProofScheme) throw Error("Unknown input proof scheme");
  const {publicKey:key, crsBytes} = scheme === inputProofScheme
    ? await fetchProofKeys(relayer, deployment) : {publicKey:await fetchPublicKey(relayer)};
  const core = [deployment.executor, deployment.oracle], transactions = [];
  const artifact = name => JSON.parse(readFileSync(join(out, name + ".sol", name + ".json")));
  async function receipt(hash) {
    const r = await mined(pub,hash);
    transactions.push(r.transactionHash);
    return r;
  }
  function actor({wallet,sealKeys}) {
    const address = wallet.account.address;
    const reader = {pub,wallet,deployment,sealKeys,relayer,nodeUrls};
    async function input(app,value) {
      const spec = {user:address,app,ty:typeof value === "boolean" ? 0 : 5};
      const proof = await attestInput(relayer,{...spec,scheme,list:await encrypt(key,value,crsBytes && {crsBytes, context:{...spec,chainId,executor:deployment.executor}})});
      if (!await verifyInput(pub,deployment.executor,spec,proof)) throw new Error("Invalid input attestation");
      return {handle:proof.handle,proof:proof.proof};
    }
    async function fees() {
      return chainId === 98000 ? {gas:20_000_000n} : {type:"legacy",gasPrice:await pub.getGasPrice()};
    }
    function contract(name,target) {
      const {abi} = artifact(name);
      return { address:target, input:value => input(target,value),
        read:(functionName,args=[]) => pub.readContract({abi,address:target,functionName,args}),
        async write(functionName,args=[],value=0n) {
          return receipt(await wallet.writeContract({abi,address:target,functionName,args,value,...await fees()}));
        },
        async amount(functionName,args,value) {
          const sealed = await input(target,value);
          return this.write(functionName,[...args,sealed.handle,sealed.proof]);
        }
      };
    }
    async function deploy(name,args) {
      const {abi,bytecode} = artifact(name);
      const r = await receipt(await wallet.deployContract({abi,bytecode:bytecode.object,args,...await fees()}));
      return contract(name,r.contractAddress);
    }
    return {address,contract,deploy,
      token:(name="FhishToken",mode=0) => deploy(name,[...core,mode,zeroAddress,1n,0,"Example units","UNIT"]),
      async open(handle) { return (await userDecrypt({...reader,handle})).value; },
      async audit(handle,r) { return (await openDelivery({...reader,handle,receipt:r})).value; }
    };
  }
  async function until(height) {
    const current = await pub.getBlockNumber();
    if (current < height && chainId === 98000) await pub.request({method:"qore_devMine",params:[toHex(height-current)]});
    const deadline = Date.now()+300_000;
    while (await pub.getBlockNumber() < height) {
      if (Date.now()>deadline) throw Error("Block deadline exceeded");
      await sleep(1000);
    }
  }
  async function decision(r) {
    const [request] = parseEventLogs({abi:oracle,logs:r.logs}).filter(e => e.address.toLowerCase() === deployment.oracle.toLowerCase());
    if (!request) throw Error("Missing oracle request");
    const deadline = Date.now()+300_000;
    while (Date.now()<deadline) {
      const result = await pub.readContract({abi:oracle,address:deployment.oracle,functionName:"receipts",args:[request.args.id]});
      if (result[6] > 0n && result[0] === request.args.handle) return result[1];
      await sleep(800);
    }
    throw Error("Oracle request did not settle: "+request.args.id);
  }
  return {A:actor(users[0]),B:actor(users[1] ?? users[0]),core,pub,until,decision,transactions};
}

/** Run the exported scenario directly with already registered wallets and a running operator stack. */
export async function runExample(url, networks, scenario) {
  if (!process.argv[1] || pathToFileURL(process.argv[1]).href !== url) return;
  const env = process.env, deployment = networks[env.FHISH_NETWORK ?? "devchain"];
  if (!deployment || !env.FHISH_RELAYER || !env.FHISH_NODES) throw Error("Set FHISH_NETWORK, FHISH_RELAYER and FHISH_NODES as described in the README");
  const users = ["A","B"].filter(role => env["FHISH_KEY_"+role]).map(role => {
    const clients = viemClients({account:privateKeyToAccount(env["FHISH_KEY_"+role]),chainId:deployment.chainId,rpcUrl:env.FHISH_RPC});
    const seed = readFileSync(env["FHISH_SEAL_FILE_"+role],"utf8").trim();
    return {...clients,sealKeys:sealKeysFromSeed(Buffer.from(seed,"hex"))};
  });
  if (!users.length) throw Error("Set FHISH_KEY_A and FHISH_SEAL_FILE_A for the registered wallet");
  const ctx = await exampleSession({pub:users[0].pub,users,deployment,relayer:env.FHISH_RELAYER,nodeUrls:env.FHISH_NODES.split(",")});
  console.log(JSON.stringify({result:await scenario(ctx),transactions:ctx.transactions},(_,v) => typeof v==="bigint" ? String(v) : v,2));
}
