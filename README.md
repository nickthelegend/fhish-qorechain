# Fhish on QoreChain

**Contracts that compute on data nobody can read, with every layer post-quantum.**

Every "encrypted app" we found among the fest's 274 projects is a locked box the chain can only store and hand back.
Fhish lets a contract *compute* on encrypted values: add them, compare them, pick between them, score them. Each
layer rests on a lattice:

- **Inputs and state:** TFHE ciphertexts (LWE), encrypted in the user's browser with Zama's tfhe 1.8.2 WASM.
- **Results:** they come back in **ML-DSA-87 signed batches**, checked on chain by QoreChain's `pqcVerify`
  precompile (`0x…0a01`).
- **Watchtower:** anyone can re-run every operation and win a fraud proof against a wrong result.
- **Decryption:** **2 of 3** nodes must take part; no machine ever holds the whole TFHE key.
- **Delivery:** a user's value is sealed to their **ML-KEM-1024** key (QoreSeal), and they combine it in their own tab.

Category: **Protocol Builders.** Fhish is a confidential-compute rollup that settles on QoreChain.

> **Status (Dec 1 2026).** Runs end to end on one machine:
> - real tfhe-rs, real ML-DSA-87, real ML-KEM-1024, in Docker and in process;
> - the contracts pass 35 Foundry tests;
> - our signatures verify on the **live** qorechain-diana precompile.
>
> **The testnet deploy is BLOCKED on test QOR:** the faucet needs Nick's sign-in. The accounts already exist; fund the
> deployer `qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz` and the nine others listed in docs/DEPLOY.md (20 QOR in all).

## The six Protocol Builders requirements

| Requirement | How Fhish meets it | Where |
|---|---|---|
| **ML-DSA-signed batches** | The coprocessor signs each batch: the op hash chain, the leaves and the result root. `postBatch` checks the signature with `pqcVerify` and computes the Merkle root from the calldata leaves itself | `FhishSettlement.postBatch`, `coprocessor.mjs` |
| **Withdrawal** | `ConfidentialQOR.unwrap` computes `moved = select(want ≤ balance, want, 0)`, makes only that value public, and pays QOR only when the oracle settles it | `examples/ConfidentialQOR.sol` |
| **Verified settlement receipt** | `fulfill` accepts a value only if its ciphertext digest is Merkle-proven in a *final, unchallenged* batch **and** two distinct committee nodes signed it with ML-DSA-87. It stores a receipt (handle, value, digest, batch, signers, hash) | `FhishDecryptionOracle.fulfill` |
| **Watchtower** | TFHE evaluation is deterministic with the public server key (we force tfhe-fft's algorithm for that). `fhish-watch` re-runs every settled op from the on-chain leaves and challenges a mismatch with a bond. The committee rules by re-running and comparing the two ciphertexts with **FHE eq, threshold-decrypted to one bit**. Fraud invalidates that batch and all later ones, rewinds, and pays the coprocessor's bond to the challenger | `watchtower.mjs`, `FhishSettlement.challenge/resolve`, `kms-node.mjs` |
| **ML-KEM data protection** | User decryption: each node's partial is sealed with QoreSeal (ML-KEM-1024 + X25519) to the user's key, which is registered on chain and bound to their ML-DSA-87 key (`pqcKeyStatus`). The dealer also seals each node's key shares to that node's ML-KEM key | `SealKeyRegistry`, `kms-node.mjs`, `setup.mjs` |
| **Threat model** | 15 threats, defences, and 8 known limits, stated plainly | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) |

## One product, three uses

- **Pay:** wrap QOR into cQOR and send encrypted amounts. An over-balance transfer moves nothing, and nobody learns that.
- **Mandate:** an AI agent pays from a budget it **cannot read**. Over-limit payments silently move nothing, so a
  prompt-injected agent learns nothing by probing. The agent can't even ask for a decryption (`NotAllowed`).
- **Score:** a lender's public, quantized linear model runs on the applicant's encrypted features. The lender learns
  only approve or decline; the applicant alone decrypts the score.

## Proof

| Claim | Evidence | Re-check |
|---|---|---|
| Every op is correct, and any two nodes decrypt (no single one can) | 7 engine tests against the real client key: every op, every node pair, wraparound, a guessed share giving garbage | `cargo test --release` in packages/engine |
| Two processes give identical ciphertext bytes | Found in our first e2e (tfhe-fft picks its FFT by timing); fixed by forcing the algorithm | `node --test packages/node/test/engine-determinism.test.mjs` |
| Browser WASM encryption works with the engine | tfhe 1.8.2 WASM → expand → compute → decrypt | `node --test packages/node/test/wasm-encrypt.test.mjs` |
| The live chain accepts our signatures | `eth_call` to qorechain-diana's `pqcVerify`: valid → true, tampered → false | `FHISH_LIVE=1 node --test packages/devchain/test/*.test.mjs` |
| Contracts | 35 Foundry tests: real ML-DSA-87 through FFI, never a canned `true` | `forge test` in packages/contracts |
| The whole system | Pay, Mandate, Score and a fraud drill in 54.5 s: 81 FHE ops, 7 signed batches, 29 on-chain ML-DSA-87 checks, 3 settled decryptions, 1 fraud proof won | [docs/proof/local-e2e.json](docs/proof/local-e2e.json), `node packages/node/src/e2e.mjs` |
| The Docker relayer | The same scenario against the containerised coprocessor and nodes | [docs/proof/docker-e2e.json](docs/proof/docker-e2e.json), `scripts/docker-up.sh` then `FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs` |

Measured costs and every test: [TESTING.md](TESTING.md).

## Architecture

```
 browser ── tfhe WASM ──► ciphertext ──► relayer /input ── expand, sha3-256, ML-DSA-87 attestation ──┐
    │                                                                                               ▼
    │   contract (FHE.sol) ── FHE.add / sub / le / select / max / eq / mul ──► FhishExecutor ── FheOp events, op hash chain, ACL
    │                                                                                               │
    │   coprocessor (tfhe-rs) ◄─────────────── watches ops, evaluates ────────────────────────────┘
    │        └── postBatch(leaves, ML-DSA-87 sig) ──► FhishSettlement ── pqcVerify ── challenge window
    │                                                    ▲         ▲
    │   watchtower (anyone) ── re-run, compare ── challenge(bond)  └── resolve: 2-of-3 committee verdict (FHE eq bit)
    │
    │   decryption nodes 0,1,2 (2 of 3 key shares each)
    │        ├── public: partials → combine → 2 ML-DSA-87 sigs ──► FhishDecryptionOracle.fulfill ── receipt ──► app callback
    │        └── user:   partials sealed with ML-KEM-1024 to the user's registered key
    └── open, verify signatures, combine in the tab ◄─────────────────────────────────────────────┘
```

| Package | What |
|---|---|
| `packages/engine` | Rust, tfhe-rs 1.8.2: ops, content-addressed ciphertexts, the 2-of-3 additive key split, partial decryption with 2^48 smudging, combine |
| `packages/contracts` | `FHE.sol` (Zama-style API), `FhishExecutor`, `FhishSettlement`, `FhishCommittee`, `FhishDecryptionOracle`, `SealKeyRegistry`, and the examples `ConfidentialQOR`, `SpendMandate`, `EncryptedScore` |
| `packages/node` | coprocessor, decryption node, watchtower (`fhish-watch`), key ceremony, deploy, client SDK, e2e |
| `packages/devchain` | Local EVM JSON-RPC node (ethereumjs 10, Cancun) whose `pqcVerify` and `pqcKeyStatus` use the official `@qorechain/pqc` |
| `packages/dashboard` | Vite + React: Overview, Pay, Mandate, Score, Verify. Encryption and decryption run in the tab |
| `packages/mcp` | Read-only MCP server: status, ops, batches, handle proofs, receipts, challenges, watchtower scan |
| `docker/`, `docker-compose.yml` | The relayer (engine + services) in containers, each mounting only its own keys |

## Run it

Needs Rust, Node 22+, pnpm, Foundry, and Docker (colima on macOS).

```bash
pnpm install && (cd packages/contracts && forge build && forge test)
```

```bash
(cd packages/engine && cargo build --release && cargo test --release)
```

```bash
node packages/node/src/e2e.mjs
```

```bash
scripts/docker-up.sh
```

```bash
FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs
```

```bash
pnpm --filter @fhish/dashboard build && pnpm --filter @fhish/dashboard preview
```

- `node packages/node/src/e2e.mjs` runs everything in one process; it writes `docs/proof/local-e2e.json`.
- `scripts/docker-up.sh` starts the relayer in Docker.
- `FHISH_E2E_EXTERNAL=1` runs the same scenario against the Docker relayer.
- The dashboard is served at http://localhost:5190.

Testnet: [docs/DEPLOY.md](docs/DEPLOY.md). MCP: `FHISH_NETWORK=local node packages/mcp/src/server.mjs` (stdio).

## QoreChain features used, verifiable in the code

- **pqcVerify** `0x…0a01`: every attestation (input, batch, decryption share, verdict, seal-key binding).
- **pqcKeyStatus** `0x…0a02`: seal keys must be bound to the account's registered ML-DSA-87 key with proven possession.
- **QoreSeal** (`@qorechain/qoreseal`): ML-KEM-1024 + X25519 envelopes for user decryption and for dealing key shares.
- **qorechain-pqc** (`@qorechain/pqc`): ML-DSA-87 signing everywhere, ML-DSA-87 verification in the devchain.
- **EVM window flow:** deploy with an unscoped window, then scope each service's window (docs/DEPLOY.md).
- **Chain specifics:**
  - EVM chain 9800;
  - log paging in 5,000-block chunks;
  - an empty-return guard for inactive precompiles;
  - the Cancun target, checked opcode by opcode against diana.

## Credits and original work

- **Fhish core** (MIT, github.com/nickthelegend/kakushi/tree/main/fhe, Oct 2026), pinned at `bb30fb5` in
  `vendor/fhish-core` as a git submodule. This build extends its design and API: Zama-style `FHE.sol`, coprocessor +
  gateway + KMS, browser WASM encryption, the deep-sea interface, and the Docker layout. Everything in `packages/` is
  new work from this fest. The QoreChain build replaces the core's two weak points:
  - **ECDSA signers** become ML-DSA-87, verified on chain.
  - **A single KMS that holds the whole client key** becomes a 2-of-3 split with sealed shares, plus settlement,
    challenges and a watchtower.
- **Zama tfhe-rs 1.8.2** (BSD-3-Clause-Clear) and the **tfhe / node-tfhe** WASM builds.
- **QoreChain kits:** `@qorechain/pqc`, `@qorechain/qoreseal`. **ethereumjs** (devchain), **viem**, **Foundry**,
  **forge-std**, **React**, **Vite**, the **MCP SDK**.

## License

MIT, Copyright (c) 2026 Nivesh Gajengi.
