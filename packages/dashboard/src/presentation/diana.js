import { createPublicClient, http, parseAbi, zeroAddress } from "viem";
import { useEffect, useState } from "react";
import { chainId, executor, score, settlement, oracle } from "../../../../deployments/diana.json";
import evidence from "./evidence.json";

export const operatorNotice = "Testnet demo: one operator runs all three decryption nodes and the coprocessor.";

const client = createPublicClient({ transport: http(import.meta.env.VITE_DIANA_READ_RPC || "https://evm-testnet.qore.host", {retryCount: 0, timeout: 8000}), cacheTime: 0 });
const abi = parseAbi([
  "function seq() view returns (uint64)", "function batchCount() view returns (uint256)",
  "function requestCount() view returns (uint256)", "function threshold() view returns (uint64)",
  "function applications(uint256) view returns (address,bytes32,bytes32,bool,bool)",
]);

async function readDiana() {
  const [network, head] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
  if (network !== chainId) throw Error("The RPC is connected to a different chain.");
  const read = (address, functionName, args) => client.readContract({address, abi, functionName, args, blockNumber:head});
  const [operations, batches, requests, threshold, ...applications] = await Promise.all([
    read(executor, "seq"), read(settlement, "batchCount"), read(oracle, "requestCount"), read(score, "threshold"),
    ...evidence.applications.map(a => read(score, "applications", [BigInt(a.id)])),
  ]);
  const decisions = applications.map(([applicant, handle, , decided, approved]) => applicant === zeroAddress ? null : {handle, decided, approved});
  return {head, operations, batches, requests, threshold, decisions};
}

export function useDiana() {
  const [state, setState] = useState({data:null, error:false});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true, timer;
    async function refresh() {
      try {
        const data = await readDiana();
        if (active) setState({data, error:false});
      } catch {
        if (active) setState({data:null, error:true});
      } finally {
        if (active) timer = setTimeout(refresh, 15000);
      }
    }
    setState({data:null, error:false});
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [attempt]);
  return {...state, retry:() => setAttempt(n => n + 1)};
}
export const explorerTx = hash => "https://explore.qore.network/tx/" + hash;
