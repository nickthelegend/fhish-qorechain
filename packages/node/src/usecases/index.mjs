// MIT · Copyright (c) 2026 Nivesh Gajengi
import * as wasm from "node-tfhe";
import { decodeEventLog } from "viem";
import { abi, artifact } from "../lib.mjs";
import { inputEncryptor, openDelivery, registerSealKey, submitInput, userDecrypt } from "../client.mjs";

export function events(receipt, name, address, eventName) {
  const event = abi(name).find(item => item.type === "event" && item.name === eventName);
  return receipt.logs.filter(log => log.address.toLowerCase() === address.toLowerCase()).flatMap(log => {
    try { return [decodeEventLog({ abi: [event], ...log }).args]; } catch { return []; }
  });
}

export function useCases({ pub, wallet, network, dep, relayer, nodeUrls, committeeKeyHashes, sealKeys, gas }) {
  const reader = { pub, wallet, network, dep, nodeUrls, committeeKeyHashes, sealKeys };
  let encrypt;
  async function input(app, value, ty = 5) {
    if (ty === 0 && typeof value !== "boolean") throw new TypeError("ballot must be boolean");
    if (ty === 5 && (typeof value === "number" && !Number.isSafeInteger(value) || BigInt(value) < 0n || BigInt(value) >= 2n ** 64n)) {
      throw new RangeError("amount must fit uint64 exactly");
    }
    encrypt ??= await inputEncryptor(wasm, relayer, dep);
    const list = await encrypt(ty, value, wallet.account.address, app);
    const { handle, proof } = await submitInput(relayer, { list, ty, scheme: dep.inputProofScheme ?? "legacy", user: wallet.account.address, app });
    return { handle, proof };
  }
  async function mined(hash) {
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`transaction reverted (${hash})`);
    return receipt;
  }
  function contract(name, address) {
    const spec = { abi: abi(name), address };
    return {
      read: (functionName, args = []) => pub.readContract({ ...spec, functionName, args }),
      async write(functionName, args = [], value = 0n) {
        return mined(await wallet.writeContract({ ...spec, functionName, args, value, gas }));
      },
    };
  }
  async function waitForHandle(handle, timeoutMs = 180_000) {
    const settlement = contract("FhishSettlement", dep.settlement);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const response = await fetch(`${relayer}/handle/${handle}`);
      if (!response.ok && response.status !== 404) throw new Error(`handle lookup failed (HTTP ${response.status})`);
      if (response.ok) {
        const result = await response.json();
        if (result.batchId != null && await settlement.read("verifyResult", [
          BigInt(result.batchId), BigInt(result.seq), handle, result.postedDigest, result.proof,
        ])) return;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    throw new Error(`timed out waiting for a final batch for ${handle}`);
  }

  const typed = (name, address) => {
    const c = contract(name, address);
    const seal = value => input(address, value);
    return { ...c, seal, async withAmount(fn, args, value) {
      const i = await seal(value);
      return c.write(fn, [...args, i.handle, i.proof]);
    } };
  };
  const multi = async (seal, values) => {
    const result = [];
    for (const value of values) result.push(await seal(value));
    return result;
  };
  return {
    input, contract, waitForHandle,
    register: mldsa => registerSealKey({ ...reader, mldsa }),
    async decrypt(handle) { await waitForHandle(handle); return userDecrypt({ ...reader, handle }); },
    async deploy(name, args) {
      const a = artifact(name);
      const receipt = await mined(await wallet.deployContract({ ...a, args, gas }));
      if (!receipt.contractAddress) throw new Error(`${name} deployment missing address`);
      return receipt;
    },
    token(address) {
      const c = typed("FhishToken", address);
      async function audit(receipt) {
        const [request] = events(receipt, "FhishToken", address, "ViewRequested");
        await waitForHandle(request.handle);
        const delivery = await openDelivery({ ...reader, handle: request.handle, receipt });
        const confirmed = await contract("FhishDecryptionOracle", dep.oracle).write("confirmDelivery", [delivery.requestId, delivery.envelopes]);
        return { value: delivery.value, nodes: delivery.nodes, requestId: delivery.requestId, request: receipt.transactionHash, confirmation: confirmed.transactionHash };
      }
      return {
        ...c, mint: (to, amount) => c.withAmount("privateMint", [to], amount),
        burn: amount => c.withAmount("privateBurn", [], amount),
        send: (to, amount) => c.withAmount("confidentialTransfer", [to], amount),
        sendFrom: (from, to, amount) => c.withAmount("confidentialTransferFrom", [from, to], amount),
        approve: (spender, amount) => c.withAmount("approve", [spender], amount),
        operator: (spender, until) => c.write("setOperator", [spender, until]),
        wrap: (to, raw) => c.write("wrap", [to, raw]),
        wrapNative: (to, wei) => c.write("wrap", [to, wei], wei),
        unwrap: amount => c.withAmount("unwrap", [], amount),
        collect: to => c.write("collect", [to]),
        setAuditor: next => c.write("setAuditor", [next]),
        grantView: (viewer, enabled) => c.write("grantView", [viewer, enabled]),
        viewBalance: async holder => audit(await c.write("requestBalanceView", [holder])),
        auditMovement: async handle => audit(await c.write("requestMovementAudit", [handle])),
        confirmView: audit, // resume from the request receipt if the batch is still in its challenge window
      };
    },
    auction(address) {
      const c = typed("SealedAuction", address);
      return { list: async size => c.write("list", [await c.seal(size)]), bid: async amount => c.write("bid", [await c.seal(amount)]),
        close: () => c.write("close"), settle: bidder => c.write("settleBid", [bidder]), collectLot: () => c.write("collectLot") };
    },
    payroll(address) {
      const c = typed("PrivatePayroll", address);
      return { pay: async (run, rows) => c.write("pay", [run, rows.map(row => row.employee), await multi(c.seal, rows.map(row => row.salary))]) };
    },
    otc(address) {
      const c = typed("ConfidentialOTC", address);
      return { offer: async (taker, sell, ask) => c.write("offer", [taker, ...await multi(c.seal, [sell, ask])]),
        fill: id => c.write("fill", [id]), cancel: id => c.write("cancel", [id]) };
    },
    lending(address) {
      const c = typed("PrivateLending", address);
      const amount = async (fn, value) => c.write(fn, [await c.seal(value)]);
      return { deposit: v => amount("deposit", v), borrow: v => amount("borrow", v), repay: v => amount("repay", v),
        withdraw: v => amount("withdraw", v), redeem: v => amount("redeemLiquidity", v),
        health: () => c.write("health"), price: ratio => c.write("setRequirement", [ratio]), liquidate: borrower => c.write("liquidate", [borrower]) };
    },
    voting(address) {
      const c = contract("SecretTally", address);
      return { async vote(yes) { const i = await input(address, yes, 0); return c.write("vote", [i.handle, i.proof]); }, close: () => c.write("close") };
    },
    score(address) {
      const c = typed("SalaryBandScore", address);
      return { band: salary => c.withAmount("checkBand", [], salary), async credit(features) {
        const inputs = await multi(c.seal, features);
        return c.write("submit", [inputs.map(i => i.handle), inputs.map(i => i.proof)]);
      } };
    },
    airdrop(address) {
      const c = typed("PrivateAirdrop", address);
      return { allocate: async (to, amount) => c.write("allocate", [to, await c.seal(amount)]), claim: () => c.write("claim") };
    },
    mandate(address) {
      const c = typed("MultiLimitMandate", address);
      return { configure: async (total, perPayment) => c.write("configure", await multi(c.seal, [total, perPayment])),
        setPayee: async (to, limit) => c.write("setPayee", [to, await c.seal(limit)]),
        pay: async (to, value) => c.write("pay", [to, await c.seal(value)]), reclaim: async value => c.write("reclaim", [await c.seal(value)]) };
    },
  };
}
