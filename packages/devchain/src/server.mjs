// Fhish devchain: a small local EVM JSON-RPC node (ethereumjs 10, Cancun) carrying QoreChain's two PQC precompiles.
//
//   0x…0a01 pqcVerify(bytes pubkey, bytes signature, bytes message) -> bool
//           real ML-DSA-87 verification with the official @qorechain/pqc library, the same check the live
//           qorechain-diana precompile performs (test/live-precompile.test.mjs signs with this library and the live
//           precompile accepts it). Gas: 25,000 + 8 per input byte, as on chain.
//   0x…0a02 pqcKeyStatus(address) -> (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)
//           backed by a local registry that qore_devRegisterPqcKey fills after checking a proof of possession,
//           standing in for the native MsgRegisterPQCKey (which has no EVM-lane equivalent).
//
// What it is not: it has no Cosmos lane, no EVM authorisation window and no consensus. Blocks are mined one per
// transaction. It exists so the whole Fhish stack (contracts, coprocessor, decryption nodes, watchtower, dashboard)
// runs end to end on one laptop with real post-quantum signatures; testnet is the real thing.
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createVM, runTx } from "@ethereumjs/vm";
import { Mainnet, Hardfork, createCustomCommon } from "@ethereumjs/common";
import { createAccessList2930Tx, createLegacyTx, createTxFromRLP } from "@ethereumjs/tx";
import { createBlock } from "@ethereumjs/block";
import { Account, createAddressFromString, bytesToHex, hexToBytes } from "@ethereumjs/util";
import { EVMError } from "@ethereumjs/evm";
import { mldsa87 } from "@qorechain/pqc";
import { decodeFunctionData, encodeAbiParameters, keccak256, parseAbi, toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

export const PQC_VERIFY = "0x0000000000000000000000000000000000000a01";
export const PQC_KEY_STATUS = "0x0000000000000000000000000000000000000a02";
const pqcAbi = parseAbi([
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
  "function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);
const DEV_MNEMONIC = "test test test test test test test test test test test junk"; // public dev mnemonic, local only
const BASE_FEE = 1_000_000_000n;
const BLOCK_GAS_LIMIT = 30_000_000n; // QoreChain's tx_max_gas

export async function startDevchain({ port = 8645, chainId = 98000, log = () => {} } = {}) {
  const pqcKeys = new Map(); // address(lowercase) -> pubkey bytes
  const stats = { pqcVerify: 0, pqcVerifyTrue: 0 };
  const oog = (gasLimit) => ({ returnValue: new Uint8Array(0), executionGasUsed: gasLimit, exceptionError: new EVMError(EVMError.errorMessages?.OUT_OF_GAS ?? "out of gas") });

  const precompiles = [
    {
      address: PQC_VERIFY,
      function: ({ data, gasLimit }) => {
        const gas = 25_000n + 8n * BigInt(data.length);
        if (gasLimit < gas) return oog(gasLimit);
        let ok = false;
        try {
          const { args } = decodeFunctionData({ abi: pqcAbi, data: toHex(data) });
          const [pk, sig, msg] = args.map((h) => hexToBytes(h));
          ok = mldsa87.verify(pk, msg, sig);
        } catch {
          ok = false; // malformed input is "not a valid signature", like the chain
        }
        stats.pqcVerify++;
        if (ok) stats.pqcVerifyTrue++;
        return { executionGasUsed: gas, returnValue: hexToBytes(encodeAbiParameters([{ type: "bool" }], [ok])) };
      },
    },
    {
      address: PQC_KEY_STATUS,
      function: ({ data, gasLimit }) => {
        if (gasLimit < 2_500n) return oog(gasLimit);
        let out = [false, 0, "0x", false];
        try {
          const { args } = decodeFunctionData({ abi: pqcAbi, data: toHex(data) });
          const pk = pqcKeys.get(args[0].toLowerCase());
          if (pk) out = [true, 1, bytesToHex(pk), true];
        } catch {}
        return {
          executionGasUsed: 2_500n,
          returnValue: hexToBytes(encodeAbiParameters([{ type: "bool" }, { type: "uint8" }, { type: "bytes" }, { type: "bool" }], out)),
        };
      },
    },
  ];

  const common = createCustomCommon({ chainId, name: "fhish-devchain" }, Mainnet, { hardfork: Hardfork.Cancun });
  const vm = await createVM({ common, evmOpts: { customPrecompiles: precompiles } });

  // Pre-fund the public dev accounts (local only).
  const devAccounts = [];
  for (let i = 0; i < 10; i++) {
    const acct = mnemonicToAccount(DEV_MNEMONIC, { addressIndex: i });
    devAccounts.push(acct.address);
    await vm.stateManager.putAccount(createAddressFromString(acct.address), new Account(0n, 10_000n * 10n ** 18n));
  }

  const blocks = [{ number: 0n, hash: keccak256(toHex("fhish-genesis")), timestamp: BigInt(Math.floor(Date.now() / 1000)), txs: [] }];
  const receipts = new Map(); // txHash -> receipt
  const txs = new Map(); // txHash -> tx json
  const logs = []; // all logs, in order
  // Calls and estimates checkpoint this same VM and revert their simulated writes. Serialize all
  // RPC operations so a simulation cannot observe or roll back another request's mined state.
  let rpcQueue = Promise.resolve();
  function onChain(fn) {
    const result = rpcQueue.then(fn);
    rpcQueue = result.then(() => {}, () => {});
    return result;
  }

  const head = () => blocks[blocks.length - 1];
  const header = (number, timestamp) => ({ number, timestamp, gasLimit: BLOCK_GAS_LIMIT, baseFeePerGas: BASE_FEE, coinbase: "0x0000000000000000000000000000000000000000" });
  const blockFor = (number, timestamp) => createBlock({ header: header(number, timestamp) }, { common });
  const q = (n) => toHex(n);

  async function sendRaw(raw) {
    const tx = createTxFromRLP(hexToBytes(raw), { common });
    if (!tx.isSigned() || !tx.verifySignature()) throw new Error("invalid signature");
    const hash = bytesToHex(tx.hash());
    const number = head().number + 1n;
    const timestamp = BigInt(Math.max(Math.floor(Date.now() / 1000), Number(head().timestamp) + 1));
    const block = blockFor(number, timestamp);
    const res = await runTx(vm, { tx, block, skipBlockGasLimitValidation: false });
    const blockHash = keccak256(toHex(`fhish-block-${number}-${hash}`));
    const from = tx.getSenderAddress().toString();
    const rlogs = (res.execResult.logs ?? []).map((l, i) => ({
      address: bytesToHex(l[0]),
      topics: l[1].map((t) => bytesToHex(t)),
      data: bytesToHex(l[2]),
      blockNumber: q(number),
      blockHash,
      transactionHash: hash,
      transactionIndex: "0x0",
      logIndex: q(logs.length + i),
      removed: false,
    }));
    const ok = !res.execResult.exceptionError;
    if (ok) logs.push(...rlogs);
    const receipt = {
      transactionHash: hash,
      transactionIndex: "0x0",
      blockHash,
      blockNumber: q(number),
      from,
      to: tx.to ? tx.to.toString() : null,
      cumulativeGasUsed: q(res.totalGasSpent),
      gasUsed: q(res.totalGasSpent),
      effectiveGasPrice: q(BASE_FEE + (tx.maxPriorityFeePerGas ?? 0n) > (tx.maxFeePerGas ?? tx.gasPrice) ? (tx.maxFeePerGas ?? tx.gasPrice) : BASE_FEE + (tx.maxPriorityFeePerGas ?? 0n)),
      contractAddress: res.createdAddress ? res.createdAddress.toString() : null,
      logs: ok ? rlogs : [],
      logsBloom: "0x" + "00".repeat(256),
      status: ok ? "0x1" : "0x0",
      type: q(tx.type),
      revertReason: ok ? undefined : bytesToHex(res.execResult.returnValue),
    };
    receipts.set(hash, receipt);
    txs.set(hash, {
      hash, from, to: receipt.to, nonce: q(tx.nonce), gas: q(tx.gasLimit), value: q(tx.value), input: bytesToHex(tx.data),
      blockHash, blockNumber: q(number), transactionIndex: "0x0", type: q(tx.type), chainId: q(chainId),
      gasPrice: q(tx.maxFeePerGas ?? tx.gasPrice), maxFeePerGas: tx.maxFeePerGas != null ? q(tx.maxFeePerGas) : undefined,
      maxPriorityFeePerGas: tx.maxPriorityFeePerGas != null ? q(tx.maxPriorityFeePerGas) : undefined,
      v: q(tx.v ?? 0n), r: q(tx.r ?? 0n), s: q(tx.s ?? 0n),
    });
    blocks.push({ number, hash: blockHash, timestamp, txs: [hash] });
    log(`block ${number} ${receipt.status === "0x1" ? "ok " : "REVERT"} gas ${res.totalGasSpent} ${hash.slice(0, 12)}`);
    return hash;
  }

  async function call(params, estimate = false) {
    const block = blockFor(head().number + 1n, head().timestamp + 1n);
    const data = hexToBytes(params.data ?? params.input ?? "0x");
    const sender = createAddressFromString(params.from ?? "0x0000000000000000000000000000000000000000");
    const requested = BigInt(params.gas ?? BLOCK_GAS_LIMIT);
    const ceiling = estimate && requested > BLOCK_GAS_LIMIT ? BLOCK_GAS_LIMIT : requested;
    let intrinsic = 0n;
    await vm.stateManager.checkpoint();
    try {
      if (estimate) {
        const fields = { to: params.to ?? undefined, data, accessList: params.accessList };
        const tx = params.accessList ? createAccessList2930Tx(fields, { common }) : createLegacyTx(fields, { common });
        intrinsic = tx.getIntrinsicGas();
        if (ceiling < intrinsic) throw new Error("intrinsic gas exceeds transaction gas limit");
        // A mined Cancun transaction starts with these accounts and its explicit access list warm.
        const journal = vm.evm.journal;
        for (const address of vm.evm.precompiles.keys()) journal.addAlwaysWarmAddress(address);
        journal.addAlwaysWarmAddress(sender.toString());
        journal.addAlwaysWarmAddress(block.header.coinbase.toString());
        if (params.to) journal.addAlwaysWarmAddress(params.to.toLowerCase());
        for (const { address, storageKeys } of params.accessList ?? []) {
          journal.addAlwaysWarmAddress(address.toLowerCase());
          for (const slot of storageKeys) journal.addAlwaysWarmSlot(address.toLowerCase(), slot.toLowerCase());
        }
      }
      const r = await vm.evm.runCall({
        to: params.to ? createAddressFromString(params.to) : undefined,
        caller: sender,
        origin: sender,
        data,
        value: params.value ? BigInt(params.value) : 0n,
        gasLimit: ceiling - intrinsic,
        block,
        skipBalance: true,
      });
      if (r.execResult.exceptionError) {
        const data = bytesToHex(r.execResult.returnValue);
        const err = new Error(`execution reverted${r.execResult.exceptionError.error && r.execResult.exceptionError.error !== "revert" ? ": " + r.execResult.exceptionError.error : ""}`);
        err.code = 3;
        err.data = data;
        throw err;
      }
      if (!estimate) return bytesToHex(r.execResult.returnValue);
      const est = ((r.execResult.executionGasUsed + intrinsic) * 13n) / 10n + 10_000n;
      return q(est > ceiling ? ceiling : est);
    } finally {
      await vm.stateManager.revert();
      vm.evm.journal.cleanJournal();
      vm.stateManager.originalStorageCache.clear();
    }
  }

  const blockJson = (b, full) => b && {
    number: q(b.number), hash: b.hash, parentHash: b.number === 0n ? "0x" + "00".repeat(32) : blocks[Number(b.number) - 1].hash,
    timestamp: q(b.timestamp), gasLimit: q(BLOCK_GAS_LIMIT), gasUsed: "0x0", baseFeePerGas: q(BASE_FEE), miner: "0x0000000000000000000000000000000000000000",
    nonce: "0x0000000000000000", difficulty: "0x0", totalDifficulty: "0x0", extraData: "0x", logsBloom: "0x" + "00".repeat(256),
    sha3Uncles: "0x" + "00".repeat(32), stateRoot: "0x" + "00".repeat(32), transactionsRoot: "0x" + "00".repeat(32), receiptsRoot: "0x" + "00".repeat(32),
    size: "0x0", uncles: [], transactions: full ? b.txs.map((h) => txs.get(h)) : b.txs,
  };
  const blockByTag = (tag) => {
    if (tag === undefined || tag === "latest" || tag === "pending" || tag === "safe" || tag === "finalized") return head();
    if (tag === "earliest") return blocks[0];
    return blocks[Number(BigInt(tag))];
  };

  const methods = {
    web3_clientVersion: () => "fhish-devchain/0.1.0 (ethereumjs 10, QoreChain PQC precompiles)",
    eth_chainId: () => q(chainId),
    net_version: () => String(chainId),
    eth_blockNumber: () => q(head().number),
    eth_gasPrice: () => q(BASE_FEE),
    eth_maxPriorityFeePerGas: () => "0x0",
    eth_accounts: () => [],
    eth_syncing: () => false,
    eth_feeHistory: ([count]) => {
      const n = Math.min(Number(BigInt(count)), blocks.length);
      return { oldestBlock: q(head().number - BigInt(n) + 1n), baseFeePerGas: Array(n + 1).fill(q(BASE_FEE)), gasUsedRatio: Array(n).fill(0), reward: Array(n).fill(["0x0"]) };
    },
    eth_getBalance: async ([addr]) => q((await vm.stateManager.getAccount(createAddressFromString(addr)))?.balance ?? 0n),
    eth_getTransactionCount: async ([addr]) => q((await vm.stateManager.getAccount(createAddressFromString(addr)))?.nonce ?? 0n),
    eth_getCode: async ([addr]) => bytesToHex(await vm.stateManager.getCode(createAddressFromString(addr))),
    eth_getStorageAt: async ([addr, slot]) => {
      const v = await vm.stateManager.getStorage(createAddressFromString(addr), hexToBytes(toHex(BigInt(slot), { size: 32 })));
      return toHex(BigInt(v.length ? bytesToHex(v) : 0), { size: 32 });
    },
    eth_getBlockByNumber: ([tag, full]) => blockJson(blockByTag(tag), full) ?? null,
    eth_getBlockByHash: ([hash, full]) => blockJson(blocks.find((b) => b.hash === hash), full) ?? null,
    eth_sendRawTransaction: ([raw]) => sendRaw(raw),
    eth_getTransactionReceipt: ([h]) => receipts.get(h) ?? null,
    eth_getTransactionByHash: ([h]) => txs.get(h) ?? null,
    eth_call: ([p]) => call(p),
    eth_estimateGas: ([p]) => call(p, true),
    eth_getLogs: ([f]) => {
      const from = f.fromBlock && f.fromBlock !== "earliest" ? BigInt(blockByTag(f.fromBlock)?.number ?? f.fromBlock) : 0n;
      const to = f.toBlock ? BigInt(blockByTag(f.toBlock)?.number ?? head().number) : head().number;
      const addrs = f.address ? (Array.isArray(f.address) ? f.address : [f.address]).map((a) => a.toLowerCase()) : null;
      return logs.filter((l) => {
        const n = BigInt(l.blockNumber);
        if (n < from || n > to) return false;
        if (addrs && !addrs.includes(l.address.toLowerCase())) return false;
        return (f.topics ?? []).every((t, i) => t == null || (Array.isArray(t) ? t.includes(l.topics[i]) : l.topics[i] === t));
      });
    },
    // Local stand-in for the native MsgRegisterPQCKey: the caller proves possession by signing
    // "qorechain-pqc-register|<chainId>|<address>" with the ML-DSA-87 key it registers.
    qore_devRegisterPqcKey: ([address, pubkey, proof]) => {
      const msg = new TextEncoder().encode(`qorechain-pqc-register|${chainId}|${address.toLowerCase()}`);
      if (!mldsa87.verify(hexToBytes(pubkey), msg, hexToBytes(proof))) throw new Error("proof of possession does not verify");
      pqcKeys.set(address.toLowerCase(), hexToBytes(pubkey));
      return true;
    },
    // Mine n empty blocks (like anvil_mine) so a challenge window can pass in a local run.
    qore_devMine: async ([n]) => {
      const count = Number(BigInt(n ?? 1));
      for (let i = 0; i < count; i++) {
        const number = head().number + 1n;
        blocks.push({ number, hash: keccak256(toHex(`fhish-empty-${number}`)), timestamp: head().timestamp + 1n, txs: [] });
      }
      return q(head().number);
    },
    qore_devStats: () => ({ blocks: blocks.length, txs: receipts.size, logs: logs.length, pqcVerifyCalls: stats.pqcVerify, pqcVerifyTrue: stats.pqcVerifyTrue, pqcKeys: pqcKeys.size }),
    qore_devAccounts: () => devAccounts,
  };

  const server = http.createServer(async (req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "content-type");
    if (req.method === "OPTIONS") return res.end();
    let body = "";
    for await (const chunk of req) body += chunk;
    const one = async (r) => {
      const fn = methods[r.method];
      if (!fn) return { jsonrpc: "2.0", id: r.id, error: { code: -32601, message: `method ${r.method} not supported by fhish-devchain` } };
      try {
        return { jsonrpc: "2.0", id: r.id, result: await onChain(() => fn(r.params ?? [])) };
      } catch (e) {
        return { jsonrpc: "2.0", id: r.id, error: { code: e.code ?? -32000, message: e.message, data: e.data } };
      }
    };
    let out;
    try {
      const parsed = JSON.parse(body);
      out = Array.isArray(parsed) ? await Promise.all(parsed.map(one)) : await one(parsed);
    } catch (e) {
      out = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } };
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? toHex(v) : v)));
  });
  await new Promise((r) => server.listen(port, process.env.FHISH_HOST ?? "127.0.0.1", r));
  return { server, port, chainId, devAccounts, close: () => new Promise((r) => server.close(r)), stats };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.DEVCHAIN_PORT ?? 8645);
  const d = await startDevchain({ port, log: (m) => process.env.DEVCHAIN_QUIET ? null : console.log(m) });
  console.log(JSON.stringify({ ready: true, rpc: `http://127.0.0.1:${d.port}`, chainId: d.chainId, devAccounts: d.devAccounts.length }));
}
