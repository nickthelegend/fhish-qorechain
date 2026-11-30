// MIT · Copyright (c) 2026 Nivesh Gajengi
import { quantity, viem } from "./common.mjs";
import { abi } from "../../packages/node/src/lib.mjs";
import { contracts } from "./common.mjs";

// Execute the mined application calls against the Diana parent block. Earlier transactions in the same block may already have changed state when the call mined.
// Preserve sender, value and calldata. Contract creation and consensus admission are outside eth_call.
export async function archivedCalls(rpc, dep, data) {
  const map = contracts(dep), rows = [];
  let callsAfterIndexZero = 0;
  for (const [i, t] of data.txs.entries()) {
    const name = map[t.to?.toLowerCase()];
    if (!name || t.input === "0x") continue;
    if (BigInt(t.transactionIndex) > 0n) callsAfterIndexZero++;
    const fn = viem.decodeFunctionData({ abi: abi(name), data: t.input }).functionName;
    const at = quantity(BigInt(t.blockNumber) - 1n), mined = BigInt(data.rcs[i].status) !== 0n;
    const request = {
      jsonrpc: "2.0",
      id: 1,
      method: "eth_call",
      params: [{ to: t.to, from: t.from, data: t.input, value: t.value, gas: t.gas }, at],
    };
    let response;
    for (let n = 0; n < 3; n++) {
      const r = await fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(30000),
      });
      if (r.ok) {
        response = await r.json();
        break;
      }
    }
    if (!response) throw Error("Diana archive RPC unavailable");
    const executed = Object.hasOwn(response, "result");
    if (!executed && !/revert/i.test(response.error?.message ?? "")) {
      throw Error(response.error?.message ?? "invalid eth_call response");
    }
    rows.push({
      tx: t.hash,
      contract: name,
      method: fn,
      block: Number(BigInt(t.blockNumber)),
      minedSuccess: mined,
      replaySuccess: executed,
    });
  }
  return {
    transactions: rows.length,
    callsAfterIndexZero,
    matching: rows.filter((r) => r.minedSuccess === r.replaySuccess).length,
    mismatches: rows.filter((r) => r.minedSuccess !== r.replaySuccess),
    methods: [...new Set(rows.map((r) => r.contract + "." + r.method))].sort(),
    witness: viem.keccak256(viem.toHex(JSON.stringify(rows))),
  };
}
