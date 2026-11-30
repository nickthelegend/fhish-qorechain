// The MCP server exposes its read-only tools to a real MCP client (SDK client over an in-memory transport).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "../src/server.mjs";

test("lists the seven read-only Fhish tools, none of which can sign", async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = buildServer();
  await server.connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    "fhish_batches", "fhish_challenges", "fhish_ops", "fhish_receipts", "fhish_status", "fhish_verify_handle", "fhish_watchtower_scan",
  ]);
  for (const t of tools) assert.doesNotMatch(t.name, /send|sign|write|challenge_now|post/);
  const bad = await client.callTool({ name: "fhish_verify_handle", arguments: { handle: "0x1234" } });
  assert.equal(bad.isError, true); // schema-checked input
  await client.close();
});
