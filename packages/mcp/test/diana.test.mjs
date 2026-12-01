import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "@qorechain/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

test("official MCP verifies the Fhish coprocessor's hybrid Diana window", {skip:process.env.FHISH_LIVE !== "1"}, async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({name:"fhish-window-check",version:"1"});
  const server = createServer();
  try {
    await server.connect(serverSide);
    await client.connect(clientSide);
    const result = await client.callTool({name:"get_pq_status",arguments:{
      network:"testnet",target:"C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC",
    }});
    assert.ok(!result.isError, result.content[0]?.text);
    const status = JSON.parse(result.content[0].text).transaction_status;
    assert.equal(status.signer,"qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk");
    assert.equal(status.pqc_layer_count,1);
    assert.equal(status.verification.verified,true);
  } finally {
    await client.close();
    await server.close();
  }
});
