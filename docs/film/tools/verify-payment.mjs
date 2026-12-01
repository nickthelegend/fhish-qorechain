// Read the original transfer and recheck its input attestation against Diana.
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";

const require = createRequire(new URL("../../../packages/dashboard/package.json", import.meta.url));
const {createPublicClient, decodeAbiParameters, decodeFunctionData, http, keccak256, parseAbi, size} = require("viem");
const readJson = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const deployment = readJson("../../../deployments/diana-original.json");
const transfer = readJson("../../../docs/proof/diana-e2e.json").steps[0].transfer;
const client = createPublicClient({transport: http("https://evm-testnet.qore.host")});
assert.equal(await client.getChainId(), 9800);
const tx = await client.getTransaction({hash: transfer});
const receipt = await client.getTransactionReceipt({hash: transfer});
assert.equal(receipt.status, "success");
assert.equal(tx.to.toLowerCase(), deployment.token.toLowerCase());
const {args: [,handle,proof]} = decodeFunctionData({
  abi: parseAbi(["function confidentialTransfer(address,bytes32,bytes)"]), data: tx.input,
});
const [commitment, publicKey, signature] = decodeAbiParameters(
  [{type:"bytes32"}, {type:"bytes"}, {type:"bytes"}], proof,
);
const blockNumber = tx.blockNumber;
const executor = (functionName, args=[]) => client.readContract({
  address:deployment.executor, blockNumber, functionName, args,
  abi:parseAbi(["function inputAttestationDigest(bytes32,bytes32,address,address) view returns (bytes32)",
    "function coprocessorKeyHash() view returns (bytes32)"]),
});
assert.equal(keccak256(publicKey), await executor("coprocessorKeyHash"));
const message = await executor("inputAttestationDigest", [handle,commitment,tx.from,tx.to]);
const verify = digest => client.readContract({
  address:"0x0000000000000000000000000000000000000a01", blockNumber,
  abi:parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]),
  functionName:"pqcVerify", args:[publicKey,signature,digest],
});
const changed = message.slice(0,-2) + (parseInt(message.slice(-2),16)^1).toString(16).padStart(2,"0");
console.log("Diana EVM block     " + blockNumber.toLocaleString("en-US"));
console.log("Transfer            " + transfer);
console.log("Ciphertext digest   " + commitment);
console.log("ML-DSA-87 signature " + size(signature).toLocaleString("en-US") + " bytes\n");
const original = await verify(message);
console.log("pqcVerify(original message)     " + original);
const modified = await verify(changed);
console.log("pqcVerify(one bit changed)      " + modified);
assert.equal(original,true);
assert.equal(modified,false);
