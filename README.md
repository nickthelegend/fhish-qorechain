# Fhish on QoreChain

Every encrypted app in our QoreChain survey was a locked box the chain could only store. Fhish lets contracts compute on what’s inside, post-quantum end to end.

Read the [developer docs](http://localhost:5190/docs/) in the dashboard preview. Start with the [five-minute payment](http://localhost:5190/docs/#quickstart), browse the [FHE.sol reference](http://localhost:5190/docs/#fhe), or build [Secret Tally](packages/contracts/src/examples/SecretTally.sol). [Run the preview](#run-it).

## The six Protocol Builders requirements

| Requirement | What a judge can check |
|---|---|
| ML-DSA-signed batches | A posted batch binds a sequence of encrypted operations to a Merkle root. The settlement contract recomputes the root from the leaves and checks the coprocessor’s ML-DSA-87 signature through QoreChain’s `pqcVerify`. [Settlement contract](packages/contracts/src/FhishSettlement.sol) |
| Withdrawal | Bob asks to unwrap 1 QOR. The contract compares the request with his encrypted balance and pays the amount the oracle settles. [ConfidentialQOR](packages/contracts/src/examples/ConfidentialQOR.sol) |
| Verified settlement receipt | Each payout requires a ciphertext digest proven in a final batch and signatures from two distinct committee nodes. The receipt records the digest, batch, amount and signers. [Decryption oracle](packages/contracts/src/FhishDecryptionOracle.sol) |
| Watchtower | Anyone can replay the operations using the public evaluation key. In the fraud drill the committee compares the disputed results under encryption, opens one bit, rewinds the batch and pays the challenger. [Watchtower](packages/node/src/watchtower.mjs) |
| ML-KEM data protection | Two nodes return signed partial decryptions in separate QoreSeal envelopes. The user’s tab checks each signature, opens the envelopes with ML-KEM-1024 + X25519 and combines the shares. [Browser client](packages/dashboard/src/lib/fhish.js) |
| Threat model | Setup uses a trusted dealer. One running node cannot decrypt alone. Two colluding nodes can, and all three demo nodes share an operator. [15 threats and eight limits](docs/THREAT_MODEL.md) |

## How to verify in 5 minutes

**Start with the recorded Docker run.** It contains transactions, ciphertext digests, receipts and watchtower decisions from the local devchain. The same steps are interactive in the dashboard on a running stack. Allow separate setup time for a cold build. [Docker run](docs/proof/docker-e2e.json) · [Local setup](#run-it)

| Time | Check | Passing evidence |
|---|---|---|
| 0–1 min | Find `balances after both transfers` in the Docker run. Alice wrapped 5 QOR, sent 1.5 and then attempted 9. | The two wallets decrypt 3,500,000 and 1,500,000 base units. The second transaction moved zero. |
| 1–2 min | Find `unwrap settled on chain`. In **Verify**, inspect the matching public decryption request. | A nonempty receipt hash, ciphertext digest, batch ID and two signers accompany exactly 1 QOR in wei. |
| 2–3 min | In **Pay**, use Alice, wrap QOR if her handle is empty, then choose **Reveal to me**. | The tab reports which nodes answered, the verified ML-DSA-87 signatures, the sizes of their ML-KEM envelopes and the balance it combined. |
| 3–4 min | Open **Mandate** and **Score**. In the run, find the agent’s refused decryption and the two lender decisions. | The owner reads 0.1 QOR remaining. The lender sees approved or declined. Alice can open her score of 840. |
| 4–5 min | In **Verify**, choose a final batch’s result and verify its inclusion. Match the fraud ruling to the `watchtower re-scan` in the run. | The contract returns true for the final result. One bad result was challenged, the batch was replaced, and all 81 operations matched on replay. |

The local devchain (98000) runs QoreChain’s PQC precompile logic and the Docker relayer. Diana (9800) has a separate read-only signature check. **Diana deployment is BLOCKED on test QOR**. Nick must sign in to the faucet and distribute 20 test QOR across the ten listed accounts. [Funding amounts](docs/DEPLOY.md) · [Nick’s checklist](docs/NICK.md)

## Proof

![Fhish displaying a signed batch from the local devchain](docs/shots/featured.jpg)

[Desktop and mobile captures of every view](docs/shots) · [Three-minute film plan](docs/FILM.md)

| Evidence | What it exercises |
|---|---|
| [In-process run](docs/proof/local-e2e.json) and [Docker run](docs/proof/docker-e2e.json) | Encrypted payments, spending limits, scoring, withdrawal and a bonded fraud challenge. Docker also checks a challenge caused by differing engine builds. |
| [Test inventory and measured costs](TESTING.md) | 35 contract tests, seven engine tests, independent-process replay, WASM compatibility, devchain and MCP tests. |
| `FHISH_LIVE=1 node --test packages/devchain/test/*.test.mjs` | Send two read-only calls to Diana. A valid signature passes and a changed message fails. |

## One product, three uses

- **Pay:** wrap QOR into cQOR and send encrypted amounts. An over-balance transfer moves nothing, and nobody learns that.
- **Mandate:** an AI agent pays from a budget it **cannot read**. Over-limit payments silently move nothing, so a
  prompt-injected agent learns nothing by probing. The agent can't even ask for a decryption (`NotAllowed`).
- **Score:** a lender's public, quantized linear model runs on the applicant's encrypted features. The lender learns
  only approve or decline; the applicant alone decrypts the score.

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
| `packages/dashboard` | Vite + React landing, Overview, Pay, Mandate, Score and Verify. Encryption and decryption run in the tab |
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
FHISH_ENABLE_DRILL=1 scripts/docker-up.sh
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
- Open the dashboard at http://localhost:5190. The local devchain mines on demand. When a batch is waiting, use **Advance challenge window**, then reveal or inspect the settled receipt. Stop the preview with Ctrl+C and the stack with `scripts/docker-up.sh down`.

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
