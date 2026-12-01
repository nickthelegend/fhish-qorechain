# Fhish MCP server

From a workspace checkout with dependencies and Foundry artifacts installed, run the Fhish stdio server against Diana.

```sh
FHISH_NETWORK=diana FHISH_COPROCESSOR=https://fhish-qorechain.vercel.app/api/fhish node packages/mcp/src/server.mjs
```

Use `fhish_batches` to find a signed Merkle root and `fhish_verify_handle` to check a ciphertext result against the settlement contract. `fhish_receipts` returns public decryption receipts and the committee signer indices.

For independent chain reads, add the official **@qorechain/mcp** as a second stdio server with command `npx` and arguments `["-y", "@qorechain/mcp@0.1.1"]`. Ask its `get_pq_status` tool for a **native** Diana transaction hash with network `testnet`. ML-DSA signatures inside Fhish EVM calldata are checked by the settlement contract. Both MCP servers can run without a wallet. [Official server and tool reference](https://docs.qorechain.io/developer-tools/mcp)
