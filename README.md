# Fhish on QoreChain

Solidity contracts that compute on encrypted data, settled in ML-DSA-87-signed batches verified by QoreChain’s `pqcVerify`.

**[Try it without a wallet on Diana →](https://fhish-qorechain.vercel.app/#/pay)** Start a demo session, enter an amount and select **Encrypt & send**. Follow your transaction into a finalized batch, then open your remaining balance in the same tab. The demo sponsors 0.01 wrapped test QOR per session. The December 6–15 refill is configured for one new account per UTC day. To use your own funds, select **Connect QoreX** on Diana (chain 9800) and wrap test QOR. [Wallet setup](docs/DEPLOY.md) · [Check an existing receipt](https://fhish-qorechain.vercel.app/payment/)

**The sponsored demo is live.** After the December 1 VPS reboot, the dedicated refill signer funded a new Diana account. That account made a fresh payment from the signed-out Pay page at block 11,103,359. The browser verified batch 85 and opened the remaining balance. [First refill](https://explore.qore.network/tx/66A3988658E89707FCBC69BE4C2867EE2CDFDD0D094C04321D519BFCA0FB3085) · [Signed-out payment](https://explore.qore.network/tx/F5BB90927FBA63FCAEAED1750777B516D4CE6844447325D9EBEE8F7F23320E40) · [Live refill status](https://fhish-api.201-18-198-162.sslip.io/status)

> **How Fhish runs**
>
> Like Zama fhEVM and Fhenix CoFHE, contracts hold ciphertext handles while a coprocessor evaluates TFHE off-chain. On Diana, settlement accepts a batch only after `pqcVerify` verifies the coprocessor’s ML-DSA-87 signature over the batch commitment. During the challenge window a watchtower can replay an operation and post a bonded fraud proof. Two committee members sign the ruling. Confirmed fraud invalidates the batch and pays the challenger. [Settlement contract](packages/contracts/src/FhishSettlement.sol) · [Diana fraud ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) · [Architecture comparison](docs/COMPAT.md)

**[Whitepaper (Markdown source)](docs/whitepaper/FHISH-WHITEPAPER.md) · [Download PDF](docs/whitepaper/fhish-whitepaper.pdf) · [Privacy audit](docs/PRIVACY.md) · [Threat model](docs/THREAT_MODEL.md) · [Testing](TESTING.md) · [Performance](docs/PERFORMANCE.md) · [Developer docs](https://fhish-qorechain.vercel.app/docs/) · [Documentation index](docs/README.md)**

## What to verify

| Judge check | Where to look |
| --- | --- |
| Encrypted transfer | On Diana, the Rust verifier checks a fresh browser proof before the gateway signs the ciphertext digest with ML-DSA-87. The recipient opened the settled payment in batch 83. [Accepted payment](https://explore.qore.network/tx/C7860D4AA87593D6A799AA4E0941529678FCE567C8424A20A2A66FFECB5425E5) · [Cross-account replay](https://explore.qore.network/tx/CBE55D9F703A2680076B16C54B7365E1C26DED185FD744A1DF8CFAE580EA0367) · [Unsigned input](https://explore.qore.network/tx/A6EAFAD61976432300917729CF2BD23B0E7D7001781ABE5BE9ED5A515AA9DA4C) |
| Who can open the result | After a wallet requests an authorized read, two nodes deliver signed partial decryptions in recipient-bound ML-KEM-1024 + X25519 envelopes. The wallet checks signatures, opens the envelopes and combines the shares. [Browser code](packages/dashboard/src/lib/fhish.js) |
| Confidential withdrawal | The oracle requires a final result proof and two distinct committee signatures. The withdrawal receipt includes the settled public payout. [Verify the 1 QOR withdrawal](https://fhish-qorechain.vercel.app/payment/) |
| Fraud and recovery | The historical Diana drill challenged an incorrect result, invalidated three batches and paid the challenger. Anyone with the public evaluation key can replay the events. [Diana transcript](docs/proof/diana-e2e.json) · [Check watchtower status](https://fhish-qorechain.vercel.app/docs/#relayer/hosted-endpoints) · [Watchtower CLI](packages/node/src/watchtower.mjs) |
| Privacy boundary | Setup used a trusted dealer. Any two decryption nodes can open ciphertexts together. Diana custody: three nodes, one operator today; independent operators on the roadmap. The team controls its root account and the quorum. The audit also records values retained by the historical test harness. [Custody evidence and disclosure findings](docs/PRIVACY.md) |

The earlier signed-out and funded-wallet payments used the input policy in effect at the time. The December 1 whitepaper describes the deployment before the gateway upgrade. [Signed-out payments and sealed reads, batches 79 and 80](docs/proof/demo-sessions-diana.json) · [Earlier funded-wallet run](docs/proof/hosted-payments-worker-update.json) · [Current gateway policy and public proof](docs/COMPAT.md#hosted-diana-input-verification)

The active supply-capped token is `0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8`. Older receipts and SpendMandate use the original token. [Deployment manifest with addresses and receipts](deployments/diana.json) · [Watch the film](docs/film/fhish.mp4)

## QoreChain tech used

| Kit or feature | How Fhish uses it | Diana evidence |
| --- | --- | --- |
| QoreX wallet · `@qorechain/react`, `@qorechain/qorex-types` | **Connect QoreX** selects its EIP-1193 provider. A funded coin-60 account approves wrapping and the encrypted transfer in QoreX. Wallet identity is visible in the client. | [Encrypted payment on the same contract, signed by the project SDK](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Wallet integration](packages/dashboard/src/lib/QorexConnect.jsx) |
| QoreX testing · `@qorechain/qorex-wallet-mock`, `@qorechain/qorex-synpress`, Playwright | The official mock signs the wrap and transfer against a local Fhish EVM. The test checks the mined sender, recipient and encrypted output handle. | [Equivalent Diana transfer](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Isolated wallet test](packages/dashboard/test/qorex.spec.mjs) |
| `@qorechain/evm` · EVM payment | The Fhish SDK uses the official viem Diana chain preset. For batch 67 it encrypted a payment, verified the input attestation and sent the call from Alice's listed account. | [Alice’s payment](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) |
| `@qorechain/sdk` · registered ML-DSA keys, hybrid native transactions and scoped EVM windows | The native signer authorizes the coprocessor to call its settlement contract. | [Coprocessor key registration](https://explore.qore.network/tx/B65619EE0B16A52C5BF2723983BFE328C3C5DEF951D4755581432C2CDBFE593B) · [Scoped window](https://explore.qore.network/tx/C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC) |
| `@qorechain/pqc` · Solidity `pqcVerify` | The coprocessor signs input attestations and batch roots. Settlement checks the signature before accepting leaves. Two committee signatures authorize a withdrawal or fraud ruling. | [Batch 67](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [Withdrawal](https://explore.qore.network/tx/4EB02A4EC342D990DC9558612889CBEFAA976C86790A635D5AC6B28E52510A39) · [Watchtower ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) |
| `@qorechain/qoreseal` · ML-KEM-1024 and Solidity `pqcKeyStatus` | SealKeyRegistry checks the signer against the account's registered ML-DSA key before binding its delivery keys. Nodes seal private replies to the reader off-chain and can confirm their envelope hashes on-chain. | [Native KEM registration](https://explore.qore.network/tx/5997AF17F5165A3801DFB8336CC00A3443875491280FD7ACDA1322AF6BC5F3CA) · [EVM key binding](https://explore.qore.network/tx/15B884B27D393183242B750C1820885AEC9EABDED9C642A324A6DE727347E0C3) · [Delivery confirmation](https://explore.qore.network/tx/48F87FBB9885CEFA4DF9AB10F8E7D9922922A4A065E78C5E9CC380D3EF121F31) |
| `@qorechain/rdk` · ciphertext digest publication | RDK prepares a 736-byte native post and settlement message from six signed leaves. **Native publication BLOCKED** pending 10,000 test QOR stake plus fees. An anchorable sidechain layer needs another 1,000 test QOR. Diana's signed simulation returned `rollup not found`. | [Final EVM source batch](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [RDK proof and funding](docs/RDK.md) |
| `@qorechain/mcp` · independent chain reads | The official MCP server verified the hybrid layer on the coprocessor's window. Fhish's MCP server inspects application receipts and Merkle proofs. | [Transaction verified by MCP](https://explore.qore.network/tx/C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC) · [Run both readers](packages/mcp/README.md) |
| EVM-to-Native cross-VM call and CosmWasm governance | The EVM decision gate recorded approval 84 in a Diana Native receipt book. Fhish's own Wasm code upload follows the governance proposal. | [Cross-VM receipt](https://explore.qore.network/tx/DFC0895B286D65F25203EDF2A1000AB4083B7B9D7FF649AFBBA36AF14944B9FE) · [Code-upload proposal](https://explore.qore.network/tx/717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62) |

In the local demo, **Connect QoreX** opens Diana Pay in the same dashboard. Select **Connect QoreX** on Diana, approve the account, wrap test QOR and choose **Encrypt & send**. QoreX can open the scoped signing window during approval. [Wallet integration guide](https://docs.qorechain.io/qorex/dapp-integration)

The fest checks dependency files and transactions from the project's listed `qor1` addresses. Judges review the Solidity precompile calls manually. **QCAI Stages 1 and 2 are BLOCKED pending Dashboard sign-in.** [Project addresses](docs/NICK.md#qor1-addresses-for-the-project-page) · [Precompile audit and test map](docs/AUDIT.md) · [Festival FAQ](https://build.qorechain.io/faq)

## Build with Fhish

Use encrypted balances for transfers, give an agent a spending limit it cannot read, or let a lender see an eligibility decision while the applicant’s score stays encrypted on chain. The examples include auctions, payroll, lending, voting and a two-chain bridge. [Quickstart](https://fhish-qorechain.vercel.app/docs/#quickstart) · [Solidity API](https://fhish-qorechain.vercel.app/docs/#fhe) · [Example projects](examples) · [Use-case guides](docs/use-cases/README.md)

### Run it

Install Rust, Node 22+, pnpm and Foundry. From the repository root:

```sh
pnpm install
(cd packages/contracts && forge build && forge test)
(cd packages/engine && cargo build --release --locked && cargo test --release --locked)
node packages/node/src/e2e.mjs
```

For the interactive local stack, start Docker, run `FHISH_ENABLE_DRILL=1 scripts/docker-up.sh`, then `FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs`. Build and preview with `pnpm --filter @fhish/dashboard build && pnpm --filter @fhish/dashboard preview`. Open the dashboard on port 5190. Stop the stack with `scripts/docker-up.sh down`. [Test inventory](TESTING.md) · [Hosting guide](deploy/README.md)

**BLOCKED** — npm publication waits for Nick. The packed 0.1.0 archives were tested with an outside consumer. The Diana CosmWasm upload still requires governance approval. Proposal 62 closed December 1 with zero voting weight and was rejected. [Package evidence](docs/proof/consumer-install.json) · [Final governance result](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62)

## Credits and license

Fhish extends the [MIT-licensed Fhish core](vendor/fhish-core) with QoreChain settlement, bonded challenges and threshold custody. The Rust engine uses Zama tfhe-rs 1.8.2. The Node and browser clients use QoreChain’s PQC and QoreSeal libraries. [Upstream notices](NOTICE.md)

MIT, Copyright (c) 2026 Nivesh Gajengi.
