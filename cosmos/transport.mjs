// MIT · Copyright (c) 2026 Nivesh Gajengi
import { Registry } from "@cosmjs/proto-signing";
import { wasmTypes } from "@cosmjs/cosmwasm-stargate";
import { StargateClient } from "@cosmjs/stargate";
import {
  EthNativeSigner,
  buildTxQuery,
  qorechainRegistryTypes,
} from "@qorechain/sdk";

const registry = new Registry([...qorechainRegistryTypes, ...wasmTypes]);

async function json(url, options) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(30000),
    ...options,
  });
  const body = await r.json();
  if (!r.ok || body.code) throw new Error(body.message ?? "HTTP " + r.status);
  return body;
}

export async function connectNative({
  rest,
  rpc,
  chainId,
  account,
  signBytesVersion = "auto",
  signMode,
  simulationGas = 50000000,
  registry: messageRegistry = registry,
}) {
  rest = rest.replace(/\/$/, "");
  const transport = await StargateClient.connect(rpc);
  if ((await transport.getChainId()) !== chainId) {
    transport.disconnect();
    throw new Error("CometBFT chain ID mismatch");
  }
  const signer = new EthNativeSigner(account, {
    registry: messageRegistry,
    signMode,
    rest,
    signBytesVersion,
  });
  const query = async (address, msg) => {
    const data = encodeURIComponent(
      Buffer.from(JSON.stringify(msg)).toString("base64"),
    );
    return (
      await json(
        rest + "/cosmwasm/wasm/v1/contract/" + address + "/smart/" + data,
      )
    ).data;
  };
  async function transact(messages, { simulateOnly = false } = {}) {
    const res = await json(
      rest + "/cosmos/auth/v1beta1/accounts/" + account.cosmos,
    );
    const base = res.account.base_account ?? res.account;
    const common = {
      messages,
      chainId,
      accountNumber: BigInt(base.account_number),
      sequence: BigInt(base.sequence),
      signBytesVersion: await signer.resolveSignBytesVersion(chainId),
    };
    const fee = (gas) => ({
      gas: String(gas),
      amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.15)) }],
    });
    const trial = signer.sign({ ...common, fee: fee(simulationGas) });
    const sim = await json(rest + "/cosmos/tx/v1beta1/simulate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tx_bytes: Buffer.from(trial.txRawBytes).toString("base64"),
      }),
    });
    const gas = Math.ceil(Number(sim.gas_info.gas_used) * 1.3);
    if (!Number.isSafeInteger(gas) || gas < 1 || gas > 50000000)
      throw new Error("Simulation exceeds the Cosmos gas limit");
    if (simulateOnly) return { gasUsed: sim.gas_info.gas_used };
    return signer.signAndBroadcast(transport, { ...common, fee: fee(gas) });
  }
  async function subscribe(source, wake, onError) {
    const url = rpc.replace(/^http/, "ws").replace(/\/$/, "") + "/websocket";
    const ws = new WebSocket(url);
    const query = buildTxQuery({ "wasm-fhish.op._contract_address": source });
    let listening = false;
    let closed = false;
    const cancel = () => {
      closed = true;
      ws.close();
    };
    await new Promise((resolve, reject) => {
      const fail = (err) => {
        if (closed) return;
        clearTimeout(timeout);
        cancel();
        if (listening) onError(err);
        else reject(err);
      };
      const timeout = setTimeout(() => fail(new Error("CometBFT subscribe timeout")), 15000);
      ws.onopen = () => ws.send(JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "subscribe", params: { query },
      }));
      ws.onerror = () => fail(new Error("CometBFT WebSocket error"));
      ws.onclose = () => fail(new Error("CometBFT WebSocket closed"));
      ws.onmessage = ({ data }) => {
        try {
          const message = JSON.parse(data);
          if (message.error) throw new Error(message.error.data ?? message.error.message);
          if (!listening) {
            if (message.id !== 1 || !message.result) return;
            clearTimeout(timeout);
            listening = true;
            resolve();
          }
          if (message.result?.query === query && message.result?.data) wake(message.result);
        } catch (err) {
          fail(err);
        }
      };
    });
    return cancel;
  }
  function execute(contract, msg, funds = []) {
    return transact([
      {
        typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract",
        value: {
          sender: account.cosmos,
          contract,
          msg: Buffer.from(JSON.stringify(msg)),
          funds,
        },
      },
    ]);
  }
  return {
    query,
    transact,
    execute,
    subscribe,
    close: () => transport.disconnect(),
  };
}
