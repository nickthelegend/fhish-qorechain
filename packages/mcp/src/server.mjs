#!/usr/bin/env node
// fhish-mcp: a read-only MCP server so an AI assistant can inspect a Fhish deployment and check its claims.
//
// It never signs or broadcasts, and it holds no secret. Every answer comes from the chain (events and storage) or
// from public ciphertexts that are checked against their on-chain digests.
//
//   FHISH_NETWORK=local|diana  FHISH_COPROCESSOR=http://127.0.0.1:8701  npx fhish-mcp
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { abi, chainIndex, claimFor, clients, loadDeployment, verifyProof, leaf, getLogsChunked } from "@fhish/node/src/lib.mjs";
import { scan } from "@fhish/node/src/watchtower.mjs";

const network = process.env.FHISH_NETWORK ?? "local";
const coprocessorUrl = process.env.FHISH_COPROCESSOR ?? "http://127.0.0.1:8701";

export function buildServer() {
  const server = new McpServer({ name: "fhish", version: "0.1.0" });
  const json = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v), 1) }] });
  const ctx = () => {
    const dep = loadDeployment(network);
    const { pub } = clients(network);
    return { dep, pub };
  };

  server.registerTool("fhish_status", {
    title: "Deployment status",
    description: "Contracts, operation count, settled sequence, batches by status, the committee and the coprocessor bond.",
    inputSchema: {},
  }, async () => {
    const { dep, pub } = ctx();
    const ex = abi("FhishExecutor");
    const st = abi("FhishSettlement");
    const idx = await chainIndex(pub, dep);
    const [seq, nextSeq, bond, window] = await Promise.all([
      pub.readContract({ address: dep.executor, abi: ex, functionName: "seq" }),
      pub.readContract({ address: dep.settlement, abi: st, functionName: "nextSeq" }),
      pub.readContract({ address: dep.settlement, abi: st, functionName: "coprocessorBond" }),
      pub.readContract({ address: dep.settlement, abi: st, functionName: "challengeWindow" }),
    ]);
    const byStatus = idx.batches.reduce((m, b) => ({ ...m, [b.final ? "Final" : b.status]: (m[b.final ? "Final" : b.status] ?? 0) + 1 }), {});
    return json({ network, chainId: dep.chainId, head: idx.head, contracts: { executor: dep.executor, settlement: dep.settlement, committee: dep.committee, oracle: dep.oracle, sealKeys: dep.sealKeys, token: dep.token },
      opsRecorded: seq, nextUnsettledSeq: nextSeq, batches: byStatus, challengeWindowBlocks: window, coprocessorBondWei: bond, committee: "2 of 3 ML-DSA-87 keys" });
  });

  server.registerTool("fhish_ops", {
    title: "Recent FHE operations",
    description: "The latest operations the executor recorded (seq, op, operands, result handle, caller) and the digest settled for each.",
    inputSchema: { limit: z.number().int().min(1).max(200).default(20) },
  }, async ({ limit }) => {
    const { dep, pub } = ctx();
    const idx = await chainIndex(pub, dep);
    return json(idx.ops.slice(-limit).map((o) => {
      const c = claimFor(idx, o.result);
      return { ...o, settledDigest: c?.digest ?? null, batch: c?.batch?.id ?? null, final: c?.batch?.final ?? false };
    }));
  });

  server.registerTool("fhish_batches", {
    title: "Settlement batches",
    description: "Every batch: range, Merkle root, status (Pending, Challenged, Invalid) and finality.",
    inputSchema: {},
  }, async () => {
    const { dep, pub } = ctx();
    const idx = await chainIndex(pub, dep);
    return json(idx.batches.map(({ leaves, ...b }) => ({ ...b, ops: leaves.length })));
  });

  server.registerTool("fhish_verify_handle", {
    title: "Verify a handle's settlement",
    description: "For a ciphertext handle: which op produced it, its settled digest, the Merkle proof, and whether the proof checks against the on-chain root and the batch is final.",
    inputSchema: { handle: z.string().regex(/^0x[0-9a-fA-F]{64}$/) },
  }, async ({ handle }) => {
    const { dep, pub } = ctx();
    const idx = await chainIndex(pub, dep);
    const c = claimFor(idx, handle.toLowerCase());
    if (!c) return json({ handle, found: false });
    if (!c.batch) return json({ handle, found: true, op: c.op, settled: false });
    const ok = verifyProof(c.proof, c.batch.root, leaf(c.op.seq, handle.toLowerCase(), c.digest));
    const onChain = await pub.readContract({ address: dep.settlement, abi: abi("FhishSettlement"), functionName: "verifyResult", args: [BigInt(c.batch.id), BigInt(c.op.seq), handle, c.digest, c.proof] });
    return json({ handle, op: c.op, batch: c.batch.id, digest: c.digest, proof: c.proof, proofMatchesRoot: ok, finalAndVerifiedOnChain: onChain });
  });

  server.registerTool("fhish_receipts", {
    title: "Decryption receipts",
    description: "Public decryptions settled by the oracle: request, handle, value, ciphertext digest, batch, which nodes signed, receipt hash.",
    inputSchema: {},
  }, async () => {
    const { dep, pub } = ctx();
    const or = abi("FhishDecryptionOracle");
    const ev = or.find((x) => x.type === "event" && x.name === "DecryptionSettled");
    const logs = await getLogsChunked(pub, { address: dep.oracle, event: ev, fromBlock: BigInt(dep.deployedAt) });
    return json(logs.map((l) => ({ ...l.args, signers: [0, 1, 2].filter((i) => (l.args.signers >> BigInt(i)) & 1n), tx: l.transactionHash })));
  });

  server.registerTool("fhish_challenges", {
    title: "Challenges and fraud proofs",
    description: "Every challenge against a batch and how the committee ruled.",
    inputSchema: {},
  }, async () => {
    const { dep, pub } = ctx();
    const st = abi("FhishSettlement");
    const n = await pub.readContract({ address: dep.settlement, abi: st, functionName: "challengeCount" });
    const out = [];
    for (let i = 0n; i < n; i++) {
      const c = await pub.readContract({ address: dep.settlement, abi: st, functionName: "challenges", args: [i] });
      out.push({ id: i, batchId: c[0], seq: c[1], result: c[2], postedDigest: c[3], challenger: c[4], bondWei: c[5], resolved: c[6], fraud: c[7] });
    }
    return json(out);
  });

  server.registerTool("fhish_watchtower_scan", {
    title: "Watchtower scan (read-only)",
    description: "Re-runs every settled FHE operation with a local tfhe-rs engine and the public server key, and reports any digest that differs from the batch. Never challenges (that needs a bonded key: use the fhish-watch CLI).",
    inputSchema: {},
  }, async () => json(await scan({ network, coprocessorUrl, challenge: false })));

  return server;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  await buildServer().connect(new StdioServerTransport());
}
