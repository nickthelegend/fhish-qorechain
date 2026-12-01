import { inputProofScheme } from "./input-domain.js";
import { createPublicClient, custom, createWalletClient, decodeAbiParameters, defineChain, encodeAbiParameters,
  hexToBytes, http, keccak256, parseAbi, parseEventLogs, toHex } from "viem";
import { qorechainTestnet } from "@qorechain/evm";
import { generateSealKeys, envelopeFromText, open as unseal } from "@qorechain/qoreseal";
import { mldsa87 } from "@qorechain/pqc";
import { combinePartials, mergePartials } from "./threshold.js";

export { generateSealKeys };
const names = { 9800: "qorechain-diana", 98000: "fhish-devchain" };
const executorAbi = parseAbi([
  "function inputHandleOf(bytes32,address,address,uint8) view returns (bytes32)",
  "function inputAttestationDigest(bytes32,bytes32,address,address) view returns (bytes32)",
  "function coprocessorKeyHash() view returns (bytes32)",
]);
const settlementAbi = parseAbi(["function verifyResult(uint256,uint64,bytes32,bytes32,bytes32[]) view returns (bool)"]);
const registryAbi = parseAbi(["function bindingDigest(address,bytes32,bytes32) view returns (bytes32)", "function register(bytes,bytes32,bytes,bytes)"]);
const oracleAbi = parseAbi(["function requestUserDecryption(bytes32) returns (uint256)",
  "event UserDecryptionRequested(uint256 indexed id, bytes32 indexed handle, address indexed user, bytes32 kemKeyHash)"]);
const committeeAbi = parseAbi(["function nodeKeyHash(uint256) view returns (bytes32)"]);
const domain = ["string","uint256","address","uint256","bytes32"].map(type => ({type}));

export function viemClients({ chainId = 9800, rpcUrl, account, provider }) {
  if (!names[chainId]) throw new Error("Unsupported Fhish chain");
  const url = rpcUrl ?? (chainId === qorechainTestnet.id ? qorechainTestnet.rpcUrls.default.http[0] : "http://127.0.0.1:8645");
  const preset = chainId === qorechainTestnet.id ? qorechainTestnet : { id: chainId, name: names[chainId], nativeCurrency: qorechainTestnet.nativeCurrency };
  const chain = defineChain({ ...preset, rpcUrls: { default: { http: [url] } } });
  return { pub: createPublicClient({chain, transport:http(url), pollingInterval:500, cacheTime:0}),
    wallet:createWalletClient({chain, transport:provider ? custom(provider) : http(url), account}) };
}
async function response(url, body) {
  const r = await fetch(url, {signal:AbortSignal.timeout(30_000), ...(body && {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})});
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(r.url).pathname}: ${(await r.text()).slice(0,250)}`);
  return r;
}
export async function fetchPublicKey(relayer) { return new Uint8Array(await (await response(relayer + "/keys/public")).arrayBuffer()); }
/** Fetch the verifier's public CRS. A strict client treats a missing CRS as an error. */
export async function fetchInputCrs(relayer) {
  return new Uint8Array(await (await response(relayer + "/keys/crs")).arrayBuffer());
}
/** Pins come from the application's trusted deployment manifest, independent of the relayer. */
export async function fetchProofKeys(relayer, deployment) {
  if (deployment.inputProofScheme !== inputProofScheme) throw new Error("Deployment does not require TFHE input proofs");
  const [publicKey, crsBytes] = await Promise.all([fetchPublicKey(relayer), fetchInputCrs(relayer)]);
  if (keccak256(publicKey) !== deployment.inputKeyHash || keccak256(crsBytes) !== deployment.inputCrsHash)
    throw new Error("Input key or CRS differs from deployment");
  return {publicKey, crsBytes};
}
export { inputProofScheme };
export async function attestInput(relayer, {user, app, ty, list, scheme = inputProofScheme}) {
  const input = {user, app, ty, list, scheme};
  const requestAttestation = async () => (await response(relayer + "/input", input)).json();
  try {
    return await requestAttestation();
  } catch (error) {
    // A long proof can outlive Node's pooled HTTP connection. The same list and
    // domain commit to the same handle, so the gateway can attest them again.
    if (error.cause?.code !== "UND_ERR_SOCKET") throw error;
    return requestAttestation();
  }
}

export async function verifyInput(pub, executor, {user, app, ty}, {handle, proof, ctDigest}) {
  const [digest, key, signature] = decodeAbiParameters([{type:"bytes32"},{type:"bytes"},{type:"bytes"}], proof);
  const read = (functionName, args) => pub.readContract({address:executor, abi:executorAbi, functionName, args});
  const [expected, message, signer] = await Promise.all([read("inputHandleOf",[digest,user,app,ty]),
    read("inputAttestationDigest",[handle,digest,user,app]), read("coprocessorKeyHash",[])]);
  return digest === ctDigest && expected === handle && keccak256(key) === signer &&
    mldsa87.verify(hexToBytes(key), hexToBytes(message), hexToBytes(signature));
}
export async function waitForResult({pub, deployment, relayer, handle, timeoutMs = 240_000}) {
  const deadline = Date.now() + timeoutMs;
  do {
    const res = await fetch(relayer + "/handle/" + handle, {signal:AbortSignal.timeout(15000)});
    if (res.ok) {
      const r = await res.json();
      if (r.batchId != null && await pub.readContract({address:deployment.settlement,abi:settlementAbi,functionName:"verifyResult",
        args:[BigInt(r.batchId),BigInt(r.seq),handle,r.postedDigest,r.proof]})) return r;
    } else if (res.status !== 404) throw new Error("Handle lookup returned HTTP " + res.status);
    await new Promise(resolve => setTimeout(resolve,1000));
  } while (Date.now() < deadline);
  throw new Error("Timed out waiting for final settlement of " + handle);
}
export async function mined(pub, hash) {
  const receipt = await pub.waitForTransactionReceipt({hash});
  if (receipt.status !== "success") throw new Error("Transaction reverted: " + hash);
  return receipt;
}
export async function registerSealKey({pub, wallet, deployment, sealKeys, publicKey, sign}) {
  const address = deployment.sealKeys;
  const kem = toHex(sealKeys.mlkemPublicKey), x = toHex(sealKeys.x25519PublicKey);
  const digest = await pub.readContract({address,abi:registryAbi,functionName:"bindingDigest",args:[wallet.account.address,keccak256(kem),x]});
  const signature = await sign(hexToBytes(digest));
  return mined(pub, await wallet.writeContract({address,abi:registryAbi,functionName:"register",args:[kem,x,toHex(publicKey),toHex(signature)]}));
}

export async function openDelivery({pub, wallet, deployment, relayer, nodeUrls, sealKeys, handle, receipt, timeoutMs = 240_000}) {
  const user = wallet.account.address.toLowerCase();
  const [request] = parseEventLogs({abi:oracleAbi,logs:receipt.logs}).filter(e =>
    e.address.toLowerCase() === deployment.oracle.toLowerCase() && e.args.user.toLowerCase() === user && e.args.handle === handle);
  if (!request || request.args.kemKeyHash !== keccak256(toHex(sealKeys.mlkemPublicKey))) throw new Error("Missing matching sealed delivery request");
  const id = request.args.id;
  const deadline = Date.now() + timeoutMs;
  const claim = await waitForResult({pub,deployment,relayer,handle,timeoutMs});
  const chainId = await pub.getChainId();
  if (!names[chainId]) throw new Error("Unknown QoreSeal chain domain");
  async function verifiedReply(url) {
    const r = await (await response(url + "/user-decrypt",{id:String(id)})).json();
    const envelope = envelopeFromText(r.envelope);
    const keyHash = await pub.readContract({address:deployment.committee,abi:committeeAbi,functionName:"nodeKeyHash",args:[BigInt(r.node)]});
    const envelopeHash = keccak256(envelope);
    const digest = keccak256(encodeAbiParameters(domain,["FHISH_USERDEC_V1",BigInt(chainId),deployment.oracle,id,envelopeHash]));
    if (keccak256(r.mldsaPublicKey) !== keyHash || !mldsa87.verify(hexToBytes(r.mldsaPublicKey),hexToBytes(digest),hexToBytes(r.signature))) throw new Error("Invalid committee signature");
    const opened = unseal({chainId:names[chainId],purpose:"fhish-user-decrypt",keys:sealKeys,envelope,aad:new TextEncoder().encode(`${id}|${handle}|${user}`)});
    const answer = JSON.parse(new TextDecoder().decode(opened));
    if (answer.v !== 1 || answer.node !== r.node || answer.handle !== handle || answer.requestId !== String(id) || answer.digest !== claim.postedDigest) throw new Error("Envelope does not match the final claim");
    return {answer, signature:{node:r.node,envelopeHash,publicKey:r.mldsaPublicKey,signature:r.signature}};
  }
  // RPC finality and a committee node's indexed head can differ by a block.
  // Reuse this mined request and any verified reply while the other nodes catch up.
  const byNode = new Map(), errors = new Map();
  let pending = [...new Set(nodeUrls)];
  while (pending.length) {
    const replies = await Promise.allSettled(pending.map(verifiedReply));
    const retry = [];
    for (const [i,reply] of replies.entries()) {
      if (reply.status === "fulfilled") {
        byNode.set(reply.value.answer.node,reply.value);
      } else {
        const message = String(reply.reason?.message ?? reply.reason);
        errors.set(pending[i],message);
        if (/ciphertext is not settled yet|no on-chain user decryption request/.test(message)) retry.push(pending[i]);
      }
    }
    if (byNode.size >= 2 || !retry.length || Date.now() >= deadline) break;
    await new Promise(resolve => setTimeout(resolve,Math.min(1000,deadline-Date.now())));
    pending = retry;
  }
  const valid = [...byNode.values()];
  if (valid.length < 2) throw new Error("Insufficient verified replies: " + [...errors.values()].join(", "));
  const answers = valid.map(r => r.answer), first = answers[0];
  if (answers.some(a => a.ty !== first.ty || JSON.stringify(a.encoding) !== JSON.stringify(first.encoding) || JSON.stringify(a.bodies) !== JSON.stringify(first.bodies))) throw new Error("Committee disagrees on ciphertext");
  return {requestId:id,value:combinePartials(first,mergePartials(answers)),digest:first.digest,nodes:answers.map(a => a.node),
    tx:receipt.transactionHash,envelopes:valid.map(r => r.signature)};
}
export async function userDecrypt(options) {
  const {wallet,pub,deployment,handle} = options;
  const receipt = await mined(pub,await wallet.writeContract({address:deployment.oracle,abi:oracleAbi,functionName:"requestUserDecryption",args:[handle]}));
  return openDelivery({...options,receipt});
}
