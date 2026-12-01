import { useEffect, useState } from "react";
import { accounts } from "../../../../docs/proof/diana-e2e.json";
import { receiptBook } from "../../../../cross-vm/diana.json";

export const rest = "https://api-testnet.qore.host";
export const proposalId = "62";
export const proposalUrl = rest + "/cosmos/gov/v1/proposals/" + proposalId;
export const submitTx = "717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62";
export const receiptUrl = rest + "/cosmwasm/wasm/v1/contract/" + receiptBook + "/smart/eyJyZWNlaXB0Ijp7ImlkIjo4NH19";
export const gateTx = "DFC0895B286D65F25203EDF2A1000AB4083B7B9D7FF649AFBBA36AF14944B9FE";
export const explorer = hash => "https://explore.qore.network/tx/" + hash;
export const headUrl = "https://rpc-testnet.qore.host/status";
export const roles = Object.entries(accounts);
export const registryUrl = (kind, address) => rest + "/qorechain/pqc/v1/" + kind + "/" + address;
export const roleName = role => ({ user_alice: "Alice", user_bob: "Bob", node0: "Node 0", node1: "Node 1", node2: "Node 2" })[role] ?? (role[0].toUpperCase() + role.slice(1));
export const short = value => value.slice(0, 9) + "…" + value.slice(-6);

const revision = "3c0a5b2a914ea6396401136ba37afdcf1b4deed1";
const repo = "nickthelegend/fhish-qorechain";
export const archiveUrl = name => "https://api.github.com/repos/" + repo + "/contents/docs/cosmos/" + name + "?ref=" + revision;
export const rawUrl = name => "https://raw.githubusercontent.com/" + repo + "/" + revision + "/docs/cosmos/" + name;

async function read(url, signal) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
  if (!response.ok) throw Error("HTTP " + response.status);
  const body = await response.json();
  if (body.code || body.error) throw Error("Query failed");
  return body;
}

// Keep each query independent so an archive or registry outage leaves the other panels usable.
export function useRead(load, refresh, interval = 60000) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const value = await load(controller.signal);
        if (!controller.signal.aborted) setResult({ load, refresh, value });
      } catch {
        if (!controller.signal.aborted) setResult({ load, refresh, error: true });
      } finally {
        if (!controller.signal.aborted && interval) timer = setTimeout(poll, interval);
      }
    }
    poll();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [load, refresh, interval]);
  return result?.load === load && result.refresh === refresh ? result : {};
}

export async function readHead(signal) {
  const { result } = await read(headUrl, signal);
  if (result.node_info.network !== "qorechain-diana") throw Error("Unexpected network");
  return result.sync_info.latest_block_height;
}

export async function readReceipt(signal) {
  const { data } = await read(receiptUrl, signal);
  if (data && (data.id !== 84 || !data.height || !data.sender)) throw Error("Unexpected receipt");
  return data;
}

export async function readProposal(signal) {
  const { proposal } = await read(proposalUrl, signal);
  if (proposal.id !== proposalId || proposal.proposer !== accounts.deployer.qor1) throw Error("Unexpected proposal");
  return proposal;
}

export async function readRegistries(signal) {
  // One pair at a time bounds the request burst to the public REST node.
  const rows = [];
  for (const [role, account] of roles) {
    signal.throwIfAborted();
    const keys = await Promise.all(["account", "kem"].map(async kind => {
      try {
        const body = await read(registryUrl(kind, account.qor1), signal);
        if (body.found === false) return { label: "Unregistered" };
        const key = body.account ?? body.key;
        if (!body.found || key.address !== account.qor1 || !key.public_key) throw Error("Invalid key");
        const signing = kind === "account";
        const expected = signing ? account.mlDsa87 : account.mlKem1024;
        const bytes = Uint8Array.from(atob(key.public_key), c => c.charCodeAt(0));
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        const hex = [...digest].map(b => b.toString(16).padStart(2, "0")).join("");
        const matches = hex === expected.sha256 && key.algorithm_id === (signing ? 1 : 2);
        const label = !matches ? "Key changed" : signing && !key.possession_proven ? "Possession unproven" : "Registered";
        return { label, height: key.created_at_height ?? key.registered_height, digest: hex };
      } catch {
        signal.throwIfAborted();
        return { label: "REST unavailable" };
      }
    }));
    rows.push({ role, account, keys });
  }
  return rows;
}

export const pageSize = 5;
export function txSearch(address, page) {
  const query = "pqc_hybrid_verify.address='" + address + "' AND pqc_hybrid_verify.status='verified'";
  return rest + "/cosmos/tx/v1beta1/txs?" + new URLSearchParams({ query, page, limit: pageSize, order_by: "ORDER_BY_DESC" });
}
export async function readTransactions(url, signal) {
  const { tx_responses, total } = await read(url, signal);
  if (!Array.isArray(tx_responses) || !/^\d+$/.test(total)) throw Error("Invalid transaction page");
  return { txs: tx_responses, total: Number(total) };
}
export async function readParity(signal) {
  const [run, comparison] = await Promise.all(["qore-local.json", "payment.json"].map(file => read(rawUrl(file), signal)));
  const pairs = [run.balances, comparison.native.balances, comparison.evm.balances];
  if (pairs.some(pair => pair.length !== 2 || pair.some(amount => !/^\d+$/.test(amount)))) throw Error("Invalid recorded balances");
  const matches = run.compactInputSha256 === comparison.compactInputSha256 && run.keySet === comparison.keySet
    && pairs.every(pair => pair.every((amount, i) => amount === pairs[0][i]));
  return { run, comparison, matches };
}
