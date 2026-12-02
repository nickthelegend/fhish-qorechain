// MIT · Copyright (c) 2026 Nivesh Gajengi
import { createRequire } from "node:module";
import { createHash, ECDH } from "node:crypto";
import { clients } from "../../packages/node/src/lib.mjs";
const native = createRequire(new URL("../../cosmos/package.json", import.meta.url));
const deps = createRequire(new URL("../../packages/node/package.json", import.meta.url));
export const { EthNativeSigner, msg, signProofOfPossession, evmToQor, openEvmWindowMsg, fetchEvmWindow, fetchPqcStatus, isRegisteredPqcKey } = native("@qorechain/sdk");
export const { mldsa87 } = deps("@qorechain/pqc");
export const { keccak256, toHex, hexToBytes, decodeEventLog, encodeFunctionData, parseAbi } = deps("viem");
const { StargateClient } = native("@cosmjs/stargate");
export const rest = "https://api-testnet.qore.host", nativeChain = "qorechain-diana";
export const wrapUnits = 10000;
export { dailyCap as maxDailyLeases } from "./budget.mjs";
export const tokenAbi = parseAbi([
  "function wrap() payable", "function balanceOf(address) view returns (bytes32)",
  "function confidentialTransfer(address,bytes32,bytes)",
  "event ConfidentialTransfer(address indexed from,address indexed to,bytes32 fromBalance,bytes32 toBalance)"
]);
export function identity(privateKey, seed) {
  const evm = clients("diana", privateKey);
  const publicKey = "0x" + ECDH.convertKey(evm.account.publicKey.slice(2), "secp256k1", "hex", "hex", "compressed");
  return { ...evm, cosmos: evmToQor(evm.account.address), privateKey, publicKey, pqc: mldsa87.keygen(seed) };
}
export async function nativeTx(actor, messages, { classical = false, maxFee = 100000, memo = "", journal, beforeBroadcast } = {}) {
  const client = await StargateClient.connect("https://rpc-testnet.qore.host");
  try {
    if (await client.getChainId() !== nativeChain) throw Error("Unexpected native chain");
    async function confirm(bytes) {
      const hash = createHash("sha256").update(bytes).digest("hex").toUpperCase();
      let receipt = await client.getTx(hash);
      if (!receipt) {
        await beforeBroadcast?.();
        receipt = await client.broadcastTx(bytes);
      }
      if (receipt.code !== 0) throw Error("Diana rejected native transaction " + hash);
      return hash;
    }
    const pending = journal?.read();
    if (pending) return await confirm(pending);
    const { account } = await fetch(rest + "/cosmos/auth/v1beta1/accounts/" + actor.cosmos).then(r => r.json());
    const base = account.base_account ?? account;
    const signer = new EthNativeSigner(actor, { rest, signMode: classical ? "classical" : "hybrid", signBytesVersion: "v2" });
    const params = { chainId: nativeChain, accountNumber: BigInt(base.account_number), sequence: BigInt(base.sequence), messages, memo, signBytesVersion: "v2" };
    const fee = gas => ({ gas: String(gas), amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.1)) }] });
    const trial = signer.sign({ ...params, fee: fee(Math.min(900000, maxFee * 10)) });
    const sim = await fetch(rest + "/cosmos/tx/v1beta1/simulate", {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({tx_bytes:Buffer.from(trial.txRawBytes).toString("base64")})}).then(r=>r.json());
    const gas = Math.ceil(Number(sim.gas_info?.gas_used) * 1.2) + 5000;
    if (!Number.isSafeInteger(gas) || gas < 5001 || Math.ceil(gas * 0.1) > maxFee) throw Error("Native simulation failed or exceeded the fee allowance: " + (sim.message ?? "fee cap").slice(0,240));
    if (journal) return await confirm(journal.save(signer.sign({ ...params, fee: fee(gas) }).txRawBytes));
    await beforeBroadcast?.();
    const result = await signer.signAndBroadcast(client, { ...params, fee: fee(gas) });
    if (result.code) throw Error("Diana rejected native transaction " + result.transactionHash);
    return result.transactionHash;
  } finally { client.disconnect(); }
}

// The latest hybrid-signed native transaction that opened this account's EVM window (public chain data).
export async function windowTx(cosmos) {
  const query = encodeURIComponent("message.sender='" + cosmos + "'");
  const r = await fetch(rest + "/cosmos/tx/v1beta1/txs?query=" + query + "&order_by=ORDER_BY_DESC&pagination.limit=50", { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error("Diana REST could not list this account's transactions");
  const found = (await r.json()).tx_responses?.find(t => t.code === 0 && t.tx.body.messages.some(m => m["@type"] === "/qorechain.pqc.v1.MsgOpenEVMWindow"));
  return found?.txhash ?? null;
}

export function bankSend(fromAddress, toAddress, amount) {
  return { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: {
    fromAddress, toAddress, amount: [{ denom: "uqor", amount: String(amount) }],
  } };
}

export async function registerSigner(actor, options = {}) {
  const query = () => fetchPqcStatus({rest, address: actor.cosmos});
  let status = await query();
  if (!status.registered) {
    const register = msg.pqc.registerPqcKeyV2({
      sender: actor.cosmos, publicKey: actor.pqc.publicKey, algorithmId: 1, keyType: "hybrid",
      ecdsaPubkey: hexToBytes(actor.publicKey),
      proofOfPossession: signProofOfPossession({chainId: nativeChain, account: actor.cosmos, keypair: actor.pqc}),
    });
    await nativeTx(actor, [register], { ...options, classical: true });
    status = await query();
  }
  if (!status.possessionProven || !isRegisteredPqcKey(status, actor.pqc.publicKey)) {
    throw Error("Registered hybrid signer does not match the wallet");
  }
}
