import { attestInput, encrypt, fetchProofKeys, mined, userDecrypt, verifyInput, viemClients } from "@fhish/sdk";
import { networks } from "@fhish/solidity";
import { parseAbi } from "viem";

const abi = parseAbi([
  "function compute(bytes32 input, bytes proof)",
  "function result(address) view returns (bytes32)",
]);

export async function doubleInBrowser({ app, relayer, nodeUrls, sealKeys, value }) {
  const provider = window.ethereum;
  if (!provider || Number(await provider.request({method:"eth_chainId"})) !== 9800) {
    throw Error("Connect a wallet on qorechain-diana (9800).");
  }
  const [user] = await provider.request({method:"eth_requestAccounts"});
  const { pub, wallet } = viemClients({chainId:9800, account:user, provider});
  const deployment = networks.diana;
  const input = {ty:5, app, user};
  const {publicKey, crsBytes} = await fetchProofKeys(relayer, deployment);
  const context = {...input, chainId:9800, executor:deployment.executor};
  const list = await encrypt(publicKey, value, {crsBytes, context});
  const attested = await attestInput(relayer, {...input, list});
  if (!await verifyInput(pub, deployment.executor, input, attested)) throw Error("Invalid input proof");
  const hash = await wallet.writeContract({address:app, abi, functionName:"compute", args:[attested.handle, attested.proof]});
  await mined(pub, hash);
  const handle = await pub.readContract({address:app, abi, functionName:"result", args:[user]});
  return userDecrypt({pub, wallet, deployment, relayer, nodeUrls, sealKeys, handle});
}
