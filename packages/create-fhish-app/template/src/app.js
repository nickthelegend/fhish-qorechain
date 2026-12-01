import { encrypt, fetchProofKeys, attestInput, verifyInput, viemClients, mined } from "@fhish/sdk";
import { networks } from "@fhish/solidity";
import { isAddress, parseAbi } from "viem";

const app = import.meta.env.VITE_APP_ADDRESS, relayer = import.meta.env.VITE_RELAYER;
const abi = parseAbi(["function compute(bytes32,bytes)", "function result(address) view returns (bytes32)"]);
const status = document.querySelector("output"), button = document.querySelector("button");
if (!app || !isAddress(app) || !relayer) {
  status.value = "Setup required. Set VITE_APP_ADDRESS and VITE_RELAYER, then restart Vite.";
  button.disabled = true;
}
document.querySelector("form").onsubmit = async event => {
  event.preventDefault(); button.disabled = true;
  try {
    if (!window.ethereum) throw Error("Connect an EVM wallet with Diana enabled.");
    if (Number(await window.ethereum.request({method:"eth_chainId"})) !== 9800) throw Error("Switch your wallet to QoreChain Diana (9800).");
    const [user] = await window.ethereum.request({method:"eth_requestAccounts"});
    const {pub,wallet} = viemClients({account:user,provider:window.ethereum});
    status.value = "Encrypting and proving on this device…";
    const input = {ty:5,app,user};
    const {publicKey,crsBytes} = await fetchProofKeys(relayer,networks.diana);
    const context = {...input,chainId:9800,executor:networks.diana.executor};
    const list = await encrypt(publicKey,BigInt(document.querySelector("input").value),{crsBytes,context});
    const attested = await attestInput(relayer,{...input,list});
    if (!await verifyInput(pub,networks.diana.executor,input,attested)) throw Error("Invalid input attestation");
    status.value = "Confirm the transaction in your wallet…";
    await mined(pub,await wallet.writeContract({address:app,abi,functionName:"compute",args:[attested.handle,attested.proof]}));
    status.value = "Encrypted result handle: " + await pub.readContract({address:app,abi,functionName:"result",args:[user]});
  } catch (error) { status.value = error.shortMessage ?? error.message; }
  finally { button.disabled = false; }
};
