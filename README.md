# Fhish on QoreChain

Solidity contracts that compute on encrypted data, settled in ML-DSA-87-signed batches verified by QoreChain’s `pqcVerify`.

**[Make a fresh encrypted payment on Diana →](https://fhish-qorechain.vercel.app/#/pay)** Connect a funded Diana wallet (chain 9800), wrap test QOR, then choose **Encrypt & send**. The browser encrypts the amount and shows the new transfer receipt. Your signing window must cover the active ConfidentialQOR contract. [Wallet setup](docs/DEPLOY.md) · [Check an existing receipt without a wallet](https://fhish-qorechain.vercel.app/payment/)

> **How Fhish runs**
>
> Like Zama fhEVM and Fhenix CoFHE, contracts hold ciphertext handles while a coprocessor evaluates TFHE off-chain. On Diana, settlement accepts a batch only after `pqcVerify` verifies the coprocessor’s ML-DSA-87 signature over the batch commitment. During the challenge window a watchtower can replay an operation and post a bonded fraud proof. Two committee members sign the ruling. Confirmed fraud invalidates the batch and pays the challenger. [Settlement contract](packages/contracts/src/FhishSettlement.sol) · [Diana fraud ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) · [Architecture comparison](docs/COMPAT.md)

**[Whitepaper (PDF)](docs/whitepaper/fhish-whitepaper.pdf) · [Privacy audit](docs/PRIVACY.md) · [Threat model](docs/THREAT_MODEL.md) · [Testing](TESTING.md) · [Performance](docs/PERFORMANCE.md) · [Developer docs](https://fhish-qorechain.vercel.app/docs/)**

## What to verify

| Judge check | Where to look |
| --- | --- |
| Encrypted transfer | Pay encrypts a uint64 in the tab. The executor records handles. The signed batch commits to the resulting ciphertext digests. Check final Merkle inclusion against the settlement contract. [Fresh payment evidence](docs/proof/hosted-payments-operator-users.json) |
| Who can open the result | After a wallet requests an authorized read, two nodes deliver signed partial decryptions in recipient-bound ML-KEM-1024 + X25519 envelopes. The wallet checks signatures, opens the envelopes and combines the shares. [Browser code](packages/dashboard/src/lib/fhish.js) |
| Confidential withdrawal | The oracle requires a final result proof and two distinct committee signatures. The withdrawal receipt includes the settled public payout. [Verify the 1 QOR withdrawal](https://fhish-qorechain.vercel.app/payment/) |
| Fraud and recovery | The historical Diana drill challenged an incorrect result, invalidated three batches and paid the challenger. Anyone with the public evaluation key can replay the events. [Diana transcript](docs/proof/diana-e2e.json) · [Live watchtower status](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Watchtower CLI](packages/node/src/watchtower.mjs) |
| Privacy boundary | Setup used a trusted dealer. Any two decryption nodes can open ciphertexts together. Three distinct Unix accounts and containers run on one VPS. The team controls its root account and the quorum. The audit also records values retained by the historical test harness. [Custody evidence and disclosure findings](docs/PRIVACY.md) |

The active supply-capped token is `0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8`. Older receipts and SpendMandate use the original token. [Deployment manifest with addresses and receipts](deployments/diana.json) · [Watch the film](docs/film/fhish.mp4)

## Build with Fhish

Use encrypted balances for transfers, give an agent a spending limit it cannot read, or let a lender see an eligibility decision while the applicant keeps the inputs private. The examples include auctions, payroll, lending, voting and a two-chain bridge. [Quickstart](https://fhish-qorechain.vercel.app/docs/#quickstart) · [Solidity API](https://fhish-qorechain.vercel.app/docs/#fhe) · [Example projects](examples) · [Use-case guides](docs/use-cases/README.md)

### Run it

Install Rust, Node 22+, pnpm and Foundry. From the repository root:

```sh
pnpm install
(cd packages/contracts && forge build && forge test)
(cd packages/engine && cargo build --release --locked && cargo test --release --locked)
node packages/node/src/e2e.mjs
```

For the interactive local stack, start Docker, run `FHISH_ENABLE_DRILL=1 scripts/docker-up.sh`, then `FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs`. Build and preview with `pnpm --filter @fhish/dashboard build && pnpm --filter @fhish/dashboard preview`. Open the dashboard on port 5190. Stop the stack with `scripts/docker-up.sh down`. [Test inventory](TESTING.md) · [Hosting guide](deploy/README.md)

**BLOCKED** — npm publication waits for Nick. The packed 0.1.0 archives were tested with an outside consumer. The Diana CosmWasm code upload requires governance approval. [Package evidence](docs/proof/consumer-install.json) · [CosmWasm proposal](docs/cosmos/DEPLOY.md)

## Credits and license

Fhish extends the [MIT-licensed Fhish core](vendor/fhish-core) with QoreChain settlement, bonded challenges and threshold custody. The Rust engine uses Zama tfhe-rs 1.8.2. The Node and browser clients use QoreChain’s PQC and QoreSeal libraries. [Upstream notices](NOTICE.md)

MIT, Copyright (c) 2026 Nivesh Gajengi.
