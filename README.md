# Fhish on QoreChain

Compute on sealed data. A lender can check an applicant’s eligibility while the financial inputs stay encrypted. Fhish gives Solidity contracts encrypted integers, comparisons and access-controlled results.

[![Fhish showing a settled encrypted credit decision and live network counters from qorechain-diana](docs/shots/featured.jpg)](https://fhish-qorechain.vercel.app/)

The landing reads the deployed score contract and network counters directly from Diana. Switch applications to inspect both public verdicts. [Approval transaction](https://explore.qore.network/tx/0EA8B9F06D3FA35903B8E8B522115141CF360E17C78557D65E5380DF82D4BADF) · [Decline transaction](https://explore.qore.network/tx/91D8372F702FB4EB8DD2FAE41F09AAE5B299D08DBEA8B0FD241B50A07DFAA40D)

[Run the preview](#run-it) · [Developer docs](https://fhish-qorechain.vercel.app/docs/) · [Deploy your first contract](https://fhish-qorechain.vercel.app/docs/#quickstart) · [Solidity API](https://fhish-qorechain.vercel.app/docs/#fhe) · [Example projects](examples)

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

## Public judge demo

Open **Check receipts on Diana** to inspect the signed encrypted input, replay Alice’s original transfer, and verify Bob’s private read request and the committee’s 1 QOR withdrawal settlement. The page reads the deployed contracts’ transactions on chain 9800. [Verify the payment](https://fhish-qorechain.vercel.app/payment/) · [Live dashboard](https://fhish-qorechain.vercel.app/) · [Developer docs](https://fhish-qorechain.vercel.app/docs/)

**Pay accepts fresh encrypted payments on Diana.** Connect a funded Diana wallet with a signing window scoped to the active token. Wrap test QOR, enter the recipient and amount, and choose **Encrypt & send**. The VPS coprocessor attests the input and posts the evaluated result. A private read also needs a window for the oracle and the recipient’s matching registered QoreSeal identity. The three nodes hold separately sealed shares. One operator controls the demo VPS. [Open Pay](https://fhish-qorechain.vercel.app/#/pay) · [Two fresh capped-token payments](https://fhish-qorechain.vercel.app/proof/hosted-payments-capped.json) · [Test results](TESTING.md#public-diana-demo) · [Custody audit](docs/PRIVACY.md)

## Diana deployment

Select **Testnet** in the explorer. The original 22 instances run on EVM chain 9800 from source revision `7776f24`. Pay now uses a 23rd deployment, ConfidentialQOR at `68bef23`, which caps total wrapped supply at the encrypted uint64 limit. Its creation input and full runtime bytecode matched the build from main. The original balances and SpendMandate stay at the original token address. Fourteen live scenarios passed, including Pay, Mandate, Score and a fraud challenge. The bridge round trip requires a second live network. Each deployment has a creation receipt and runtime bytecode hash. [Deployment manifest](deployments/diana.json) · [End-to-end evidence](docs/proof/diana-e2e.json)

| Contract instance | Diana address | Creation block |
|---|---|---:|
| FhishExecutor | [`0x837f8277c539211ab45316381c61dc2f372a4b76`](https://explore.qore.network/address/0x837f8277c539211ab45316381c61dc2f372a4b76) | [11,050,411](https://explore.qore.network/tx/DC653F95763B15E3B1ACF3252C9B8FDDDFBCF918342AB83780F707E036C7143B) |
| FhishCommittee | [`0x9e14ce235494f7c313265bc889d5f3719f4455b8`](https://explore.qore.network/address/0x9e14ce235494f7c313265bc889d5f3719f4455b8) | [11,050,413](https://explore.qore.network/tx/70060547614A9D3006AC370DAAB053CE4AEFA99F393F5402EB6ECFD3BEDF3915) |
| FhishSettlement | [`0xc0f79c4479cc3926334d4a836080e1daade2f1aa`](https://explore.qore.network/address/0xc0f79c4479cc3926334d4a836080e1daade2f1aa) | [11,050,415](https://explore.qore.network/tx/56487128FAC0FF3DE368346F7A37C7754FD0C00A92F34BF89CD174D152D61D35) |
| SealKeyRegistry | [`0xf158e1dae24bc4102e168c3c460d86b3db00790b`](https://explore.qore.network/address/0xf158e1dae24bc4102e168c3c460d86b3db00790b) | [11,050,417](https://explore.qore.network/tx/758F884F9CB522E68F9872ED77AE3854045FA953B7CECEB6912412BB356A8EA3) |
| FhishDecryptionOracle | [`0x02e87d3209d935260d02701a1f1809ae9c0dfae5`](https://explore.qore.network/address/0x02e87d3209d935260d02701a1f1809ae9c0dfae5) | [11,050,419](https://explore.qore.network/tx/7770F204A66617F0A212040E918B817679087CD46774FF893C5285BC0F22D73A) |
| ConfidentialQOR (active, supply cap) | [`0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8`](https://explore.qore.network/address/0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8) | [11,079,044](https://explore.qore.network/tx/17C6D773D207A0D119347B8DBA223E410464F0192306B7D86CD4C7B89E266E16) |
| ConfidentialQOR (original) | [`0x1e5e59ab07bb5f03e453e68a25d6b9aaa36fb6c6`](https://explore.qore.network/address/0x1e5e59ab07bb5f03e453e68a25d6b9aaa36fb6c6) | [11,050,421](https://explore.qore.network/tx/9C82F0D3798292A41E3CC6D2DA7EBFF9A7753593C8CF2242E6DABAA8D20A5AB0) |
| SpendMandate | [`0x0608542ececbe3e409a9a3e5fc2c2ad6e7815fd1`](https://explore.qore.network/address/0x0608542ececbe3e409a9a3e5fc2c2ad6e7815fd1) | [11,050,424](https://explore.qore.network/tx/A5FCC41BBD82C775BA5548136776D15087F60A31F88905474462934324FF6D31) |
| EncryptedScore | [`0x8170e1fcc04477a0b3bb7d072670aa61fd3ea189`](https://explore.qore.network/address/0x8170e1fcc04477a0b3bb7d072670aa61fd3ea189) | [11,050,426](https://explore.qore.network/tx/F1AF7E80BC0DCA9B45C1F6F125A6FD6CE4F3BC409B185D90873B34B27D8DBCAF) |
| FhishToken (Cash) | [`0x4328d6ef2306f838849685035facb97461c76c28`](https://explore.qore.network/address/0x4328d6ef2306f838849685035facb97461c76c28) | [11,050,429](https://explore.qore.network/tx/A4CC7DD7ADC1C6EA49547AF2C76DE0E2263E593C7FD546B832B839DC7D7546B2) |
| FhishToken (Goods) | [`0x4b87f9ff67bce2f47c30298006b8cfaf95838e96`](https://explore.qore.network/address/0x4b87f9ff67bce2f47c30298006b8cfaf95838e96) | [11,050,432](https://explore.qore.network/tx/C8096E587C72017535F45831FC9C4715775AC62F0340AE3B15C3B30D08BAECCE) |
| FhishToken (Native) | [`0xf2a07dad02f95c18eba09f84c6ad7b76b651150a`](https://explore.qore.network/address/0xf2a07dad02f95c18eba09f84c6ad7b76b651150a) | [11,050,435](https://explore.qore.network/tx/C702862FE9FC38459273EBDC1ED0E46E9FD261C1E43265BEBF3104EC77DBF257) |
| PrivatePayroll | [`0x20a8cb6cc3069b6a22cd165b2ee2bf0a590c0b82`](https://explore.qore.network/address/0x20a8cb6cc3069b6a22cd165b2ee2bf0a590c0b82) | [11,050,438](https://explore.qore.network/tx/264D793382BBC31DE5EB9A9D4BF81BB797E79ED7C75C4FCD857C5B1A0228B4D1) |
| ConfidentialOTC | [`0x3632c85a0d0020aca75666572d07dde25eee9f43`](https://explore.qore.network/address/0x3632c85a0d0020aca75666572d07dde25eee9f43) | [11,050,440](https://explore.qore.network/tx/BC52B46139A85C578477327E0A67F8A86BF680EF041ECECE152ACCA2FC29B918) |
| PrivateLending | [`0x025e524648acfdbfab79ca92113399474b401afe`](https://explore.qore.network/address/0x025e524648acfdbfab79ca92113399474b401afe) | [11,050,442](https://explore.qore.network/tx/2EBD08D7D7ECBD3A1B42BC58AC365039F6C019E9EC29766D61068B0D82D3DB37) |
| SalaryBandScore | [`0x9c42efb27de2a422dbfa3c4a98a8513fb256989f`](https://explore.qore.network/address/0x9c42efb27de2a422dbfa3c4a98a8513fb256989f) | [11,050,445](https://explore.qore.network/tx/892E49EB2ED703022AF40D3F5A15593C57A84900560269EA334441BA4D2412B7) |
| PrivateAirdrop | [`0x474d0f38248ba36162b9d739ed7fda0385f37648`](https://explore.qore.network/address/0x474d0f38248ba36162b9d739ed7fda0385f37648) | [11,050,447](https://explore.qore.network/tx/42C2A117590F35DF056494EC81D251CFE5CBADDDEF3428F1748CEACD7B3C3363) |
| MultiLimitMandate | [`0xc7cd5c8a8b2fb399edc0d5c763dab7a266908191`](https://explore.qore.network/address/0xc7cd5c8a8b2fb399edc0d5c763dab7a266908191) | [11,050,449](https://explore.qore.network/tx/B05872431ADD4C78A81F0711B97A5BA4F2DB19FB02C73F1939D23D7C799F317E) |
| BridgeEscrow | [`0x9f2d9ade78b4737a8775ea54acd439403f58e2f5`](https://explore.qore.network/address/0x9f2d9ade78b4737a8775ea54acd439403f58e2f5) | [11,050,452](https://explore.qore.network/tx/AE0E9A084E6A969AC66FC5148B7030E728E966F290A15A1700AC4B75304CF111) |
| BridgedQOR | [`0x10837dfd3151b25235c249f87e1ccefdb9f66877`](https://explore.qore.network/address/0x10837dfd3151b25235c249f87e1ccefdb9f66877) | [11,050,454](https://explore.qore.network/tx/0668D270E8D4D7E85D9D0195AC74866ABA0ADE8512D39248246608E772F5D46F) |
| FhishToken (BridgeWrapper) | [`0x27ccee85abc03c6f4ed2935746daf6273ba9757b`](https://explore.qore.network/address/0x27ccee85abc03c6f4ed2935746daf6273ba9757b) | [11,050,457](https://explore.qore.network/tx/DA88C340E915CE5AEF47C2FAA1CB5853E12F260F4759F496DDE118E53E667EC2) |
| SealedAuction | [`0xdab1d3d78b59363b8853032dc8e17adbad4e1081`](https://explore.qore.network/address/0xdab1d3d78b59363b8853032dc8e17adbad4e1081) | [11,050,460](https://explore.qore.network/tx/A15491E9BE46E5E98D0CB84B9E8F13D0AAEC195076F5C18F1B5007D2D4EFFF18) |
| SecretTally | [`0xc317d94acfa7de15d1be467edc7e5e76950d43f1`](https://explore.qore.network/address/0xc317d94acfa7de15d1be467edc7e5e76950d43f1) | [11,050,463](https://explore.qore.network/tx/E853CBD89493C7FA0DF9B79B324006FB988C5CAC7D26186600FC49297B0E24D3) |

## Proof

[Desktop and mobile captures of every view](docs/shots) · [Three-minute film plan](docs/FILM.md)

| Evidence | What it exercises |
|---|---|
| [In-process run](docs/proof/local-e2e.json) and [Docker run](docs/proof/docker-e2e.json) | Encrypted payments, spending limits, scoring, withdrawal and a bonded fraud challenge. Docker also checks a challenge caused by differing engine builds. |
| [Test inventory and measured costs](TESTING.md) | [46 passing contract tests](docs/proof/use-cases-suites.json), seven engine tests, independent-process replay, WASM compatibility, devchain and MCP tests. |
| `FHISH_LIVE=1 node --test packages/devchain/test/*.test.mjs` | Send two read-only calls to Diana. A valid signature passes and a changed message fails. |

## Dashboard applications

- **Pay:** wrap QOR into cQOR and send encrypted amounts. An over-balance transfer moves nothing, and nobody learns that.
- **Mandate:** an AI agent pays from a budget it **cannot read**. Over-limit payments silently move nothing, so a
  prompt-injected agent learns nothing by probing. The agent can't even ask for a decryption (`NotAllowed`).
- **Score:** a lender's public, quantized linear model runs on the applicant's encrypted features. The lender learns
  only approve or decline; the applicant alone decrypts the score.

## Confidential token and use cases

The [Use cases guide](docs/use-cases/README.md) includes runnable Node SDK examples and names what each application makes public. Open the [developer docs](http://localhost:5190/docs/#use-cases) while the dashboard is running.

| Build | Guides |
| --- | --- |
| Issue, convert and move private assets | [Confidential token](docs/use-cases/token.md) · [Two-chain bridge](docs/use-cases/bridge.md) |
| Settle trades and loans | [Sealed-bid auction](docs/use-cases/auction.md) · [Bilateral OTC swap](docs/use-cases/swap.md) · [Private lending](docs/use-cases/lending.md) |
| Pay and delegate | [Payroll](docs/use-cases/payroll.md) · [Airdrop and claim](docs/use-cases/airdrop.md) · [Agent spend mandate](docs/use-cases/mandate.md) |
| Make decisions on encrypted inputs | [Voting with Secret Tally](docs/use-cases/voting.md) · [Salary band and credit check](docs/use-cases/score.md) |

The [executable scenarios](packages/node/src/usecases/scenarios.mjs) check balances, permissions and settlement. The [Docker run](docs/proof/use-cases-docker.json) records the transactions. Its [independent watchtower replay](docs/proof/use-cases-replay.json) checked all 616 operations across 26 valid batches.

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
  gateway + KMS, browser WASM encryption, the sealed-glass dashboard, and the Docker layout. Everything in `packages/` is
  new work from this fest. The QoreChain build replaces the core's two weak points:
  - **ECDSA signers** become ML-DSA-87, verified on chain.
  - **A single KMS that holds the whole client key** becomes a 2-of-3 split with sealed shares, plus settlement,
    challenges and a watchtower.
- **Zama tfhe-rs 1.8.2** (BSD-3-Clause-Clear) and the **tfhe / node-tfhe** WASM builds.
- **QoreChain kits:** `@qorechain/pqc`, `@qorechain/qoreseal`. **ethereumjs** (devchain), **viem**, **Foundry**,
  **forge-std**, **React**, **Vite**, the **MCP SDK**.

## License

MIT, Copyright (c) 2026 Nivesh Gajengi.
