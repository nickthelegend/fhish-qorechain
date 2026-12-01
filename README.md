# Fhish on QoreChain

> **Diana testnet** · TFHE (LWE), ML-DSA-87 and ML-KEM-1024 are the post-quantum layers. Input proofs use classical pairings. One operator runs all three testnet committee nodes. [Verifier transcript](docs/proof/input-verifier-diana.json)

A lender can publish an eligibility decision while the borrower’s score stays encrypted during computation. Solidity records handles, an off-chain coprocessor evaluates TFHE ciphertexts, and QoreChain’s Diana testnet settles signed batches. [Scoring contract](packages/contracts/src/examples/EncryptedScore.sol#L53) · [Two Diana verdicts](docs/proof/claims-diana-readback.json#L18) · [Diana proof index](https://fhish-qorechain.vercel.app/proof)

At block 11,109,394 the public watchtower checked all **1,106 posted leaves across 89 Diana batches** with the evaluator for each posting epoch. **1,105 matched, one differed, and zero were unavailable.** The difference was the deliberately wrong addition at sequence 103. A funded watcher challenged it in time. Every finalized leaf matched. Check the reported differences against Diana with `node scripts/challenge-watch.mjs`. [Local monitor output](docs/proof/challenge-watch-diana.json) · [GitHub checks every 30 minutes](https://github.com/nickthelegend/fhish-qorechain/actions/workflows/challenge-watch.yml) · [Live watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Before and after, with engine provenance](docs/proof/watchtower-epochs-diana.json) · [Replay instructions](packages/dashboard/src/docs/pages/watchtower.mdx)

To check an input proof yourself, use the [public verifier and signed log](docs/COMPAT.md#replay-the-signed-proof-check-log). The [fresh dealer rehearsal](https://explore.qore.network/tx/AB67090C917D182123CA82BCBAC9469CC00FE0E30661807FCF954D0489B9CFD6) used disposable shares and committed its transcript hash to Diana.

Diana finalized the ten stalled operations (sequences 1044–1053) in batch 87 after the deployer transferred 2.0 test QOR to the coprocessor. [Funding receipt](https://explore.qore.network/tx/0287172B207B2AE3B55799F59B727E693211ADCF1641660F3D010AE5FAB2E34D) · [Batch 87](https://fhish-api.201-18-198-162.sslip.io/batch/87)

## Claims and evidence

| What you can check | Evidence and scope |
| --- | --- |
| The active key set’s custody transcript hashes to the SHA-256 in the Diana memo at block **11,079,968**. | Run `node scripts/verify-ceremony.mjs` from the checkout. It checks the active transcript (`96c4385074703588f8ab6abc83f830c771ccbabebe6d0d57bcb67db5e0198a41`) and the separate disposable rehearsal against their mined memos. [Active transcript](docs/proof/dealer-transcript-diana.json) · [On-chain memo](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F3E425D55453F058975DD6E02EF110B3DD886D41D5E53C5FC194759CD6B4AD28) · [Both verification results](docs/proof/ceremony-verification-diana.json) |
| A sponsored account paid at Diana block **11,103,359**. The browser reported opening its remaining balance with nodes 1 and 2. | The payment, private-read request and final inclusion of the result in batch **85** were rechecked by RPC. The opening was observed in the original browser run. [Payment](https://explore.qore.network/tx/F5BB90927FBA63FCAEAED1750777B516D4CE6844447325D9EBEE8F7F23320E40) · [Browser record](docs/proof/post-reboot-payment-diana.json) · [RPC readback](docs/proof/claims-diana-readback.json) |
| The hosted gateway checks an input proof before its signer attests the ciphertext digest. The executor checks the attestation. | Batch **83** contains the accepted payment result. Cross-account reuse and an unsigned input both reverted. The proof check happens off-chain and depends on the attestor. [Verifier call](packages/node/src/coprocessor.mjs#L220) · [Executor](packages/contracts/src/FhishExecutor.sol#L152) · [Proof and both rejected transactions](docs/proof/input-verifier-diana.json) |
| Settlement verifies an ML-DSA-87 signature over the batch commitment. A funded watcher can challenge during the bond window. | Batch **67** passed a fresh signature and Merkle-root check. The fraud drill invalidated batches **6–8** and paid the challenger **1.5 QOR**. Replay needs the evaluation key, a compatible evaluator and available ciphertexts. [Settlement](packages/contracts/src/FhishSettlement.sol#L128) · [Batch](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [Ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) |
| An authorized reader can open signed partial decryptions. The historical 1 QOR withdrawal had a public requested amount and public payout. | The browser checks recipient-bound envelopes and combines distinct replies. The legacy withdrawal settled with signer bitmap **3**. [Browser verification](packages/dashboard/src/lib/fhish.js#L231) · [Legacy unwrap](packages/contracts/src/examples/ConfidentialQOR.sol#L95) · [Withdrawal](https://explore.qore.network/tx/4EB02A4EC342D990DC9558612889CBEFAA976C86790A635D5AC6B28E52510A39) |
| Diana native receipt **84** records approval of application **1**. The two-VM confidential payment ran locally. | The gate emitted `Crossed(false, …)` and the receipt book stored the note at block **11,054,883**. The custom grant payout still needs governance approval. [Diana record](cross-vm/diana.json) · [Gate transaction](https://explore.qore.network/tx/DFC0895B286D65F25203EDF2A1000AB4083B7B9D7FF649AFBBA36AF14944B9FE) · [Local payment and runtimes](docs/cosmos/payment.json) |
| Audit rerun on December 2 IST | Default Foundry profile **46 passed, 2 skipped**. Selected Node checks **13 passed, 0 skipped**, including the live Diana precompile and official MCP window check. [Commands, test scope and full claims inventory](docs/CLAIMS.md) |

**[Try Pay on Diana](https://fhish-qorechain.vercel.app/#/pay)**. When a funded demo session is available, enter an amount from the sponsored 0.01 wrapped test QOR balance, choose **Encrypt & send**, and keep the same tab open to read the result. The service signs for the demo account and sends to a fixed recipient. The browser holds the keys for the sealed replies. A fresh signed-out payment finalized in batch 88 and the browser opened the remaining balance with all three nodes. The refill budget covers one new account and 0.104545 test QOR for settlement per UTC day December 6–15. For a funded account, select **Connect QoreX** on Diana (chain 9800) and wrap test QOR. [Verified payment](https://explore.qore.network/tx/FBAFFA4F34507BD4630D958DB9BC1EB5FDFA406D71F437878C72056292EAC02C) · [Browser record](docs/proof/settlement-recovery-payment-diana.json) · [Session code](deploy/demo/server.mjs#L38) · [Refill budget](deploy/demo/budget.mjs#L3) · [First refill](https://explore.qore.network/tx/66A3988658E89707FCBC69BE4C2867EE2CDFDD0D094C04321D519BFCA0FB3085) · [Service status](https://fhish-api.201-18-198-162.sslip.io/status) · [Read an existing receipt](https://fhish-qorechain.vercel.app/payment/)

## Honest limits

- **One operator, trusted dealer.** A dealer created the TFHE key. One team administers all three Diana nodes on one VPS. Any two can decrypt together and sign a ruling. Addresses, deposits, payouts and verdicts are public. Historical test journals and earlier Git revisions exposed authorized openings. [Custody audit](docs/proof/operator-users-diana.json) · [Privacy findings](docs/PRIVACY.md) · [Threat model](docs/THREAT_MODEL.md)
- **Diana CosmWasm deployment needs governance approval.** Proposal 62 closed December 1 with zero voting weight and was rejected. The released Wasm checksum had no match among 870 listed code records at the audit. [Governance result](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62) · [Readback](docs/proof/claims-diana-readback.json)
- **npm publication is pending.** The three local 0.1.0 archives matched the recorded external-consumer run. Pack from the checkout to use the current code. [Consumer record](docs/proof/consumer-install.json) · [Package quickstart](https://fhish-qorechain.vercel.app/docs/quickstart/)

The active Pay token is `0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8`. SpendMandate and the historical 1 QOR withdrawal use the legacy token. Payments in batches 72, 73, 79 and 80 predate the gateway proof upgrade. The revised whitepaper distinguishes the original experiments from the live input policy. [Deployment manifest](deployments/diana.json) · [Input policy](docs/COMPAT.md#hosted-diana-input-verification) · [Whitepaper](docs/whitepaper/FHISH-WHITEPAPER.md) · [PDF](docs/whitepaper/fhish-whitepaper.pdf) · [Film](docs/film/fhish.mp4)

## QoreChain tech used

| Kit or feature | How Fhish uses it | Diana evidence |
| --- | --- | --- |
| QoreX wallet · `@qorechain/react`, `@qorechain/qorex-types` | **Connect QoreX** selects its EIP-1193 provider and displays the connected EVM address. The linked Diana payment used the SDK signer. | [Encrypted payment on the same contract, signed by the project SDK](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Wallet integration](packages/dashboard/src/lib/QorexConnect.jsx) |
| QoreX testing · `@qorechain/qorex-wallet-mock`, `@qorechain/qorex-synpress`, Playwright | The official mock signs the wrap and transfer against a local Fhish EVM. The test checks the mined sender, recipient and encrypted output handle. | [Equivalent Diana transfer](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Isolated wallet test](packages/dashboard/test/qorex.spec.mjs) |
| `@qorechain/evm` · EVM payment | The Fhish SDK uses the official viem Diana chain preset. For batch 67 it encrypted a payment, verified the input attestation and sent the call from Alice's listed account. | [Alice’s payment](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) |
| `@qorechain/sdk` · registered ML-DSA keys, hybrid native transactions and scoped EVM windows | The native signer authorizes the coprocessor to call its settlement contract. | [Coprocessor key registration](https://explore.qore.network/tx/B65619EE0B16A52C5BF2723983BFE328C3C5DEF951D4755581432C2CDBFE593B) · [Scoped window](https://explore.qore.network/tx/C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC) |
| `@qorechain/pqc` · Solidity `pqcVerify` | The coprocessor signs input attestations and batch commitments. Settlement checks the signature before accepting leaves. Two committee signatures authorize a withdrawal or fraud ruling. | [Batch 67](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [Withdrawal](https://explore.qore.network/tx/4EB02A4EC342D990DC9558612889CBEFAA976C86790A635D5AC6B28E52510A39) · [Watchtower ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) |
| `@qorechain/qoreseal` · ML-KEM-1024 and Solidity `pqcKeyStatus` | SealKeyRegistry checks the signer against the account's registered ML-DSA key before binding its delivery keys. Nodes seal private replies to the reader off-chain and can confirm their envelope hashes on-chain. | [Native KEM registration](https://explore.qore.network/tx/5997AF17F5165A3801DFB8336CC00A3443875491280FD7ACDA1322AF6BC5F3CA) · [EVM key binding](https://explore.qore.network/tx/15B884B27D393183242B750C1820885AEC9EABDED9C642A324A6DE727347E0C3) · [Delivery confirmation](https://explore.qore.network/tx/48F87FBB9885CEFA4DF9AB10F8E7D9922922A4A065E78C5E9CC380D3EF121F31) |
| `@qorechain/rdk` · ciphertext digest publication | RDK prepares a 736-byte digest payload and a settlement message from the six leaves of a signed batch. **Native publication BLOCKED** pending 10,000 test QOR stake plus fees. An anchorable sidechain layer needs another 1,000 test QOR. Diana's signed simulation returned `rollup not found`. | [Final EVM source batch](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [RDK proof and funding](docs/RDK.md) |
| `@qorechain/mcp` · independent chain reads | The official MCP server verified the hybrid layer on the coprocessor's window. Fhish's MCP server inspects application receipts and Merkle proofs. | [Transaction verified by MCP](https://explore.qore.network/tx/C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC) · [Run both readers](packages/mcp/README.md) |
| EVM-to-Native cross-VM call and CosmWasm governance | The EVM decision gate recorded application 1’s approval as native receipt 84. The Fhish Wasm upload requires a new approved governance action. | [Cross-VM receipt](https://explore.qore.network/tx/DFC0895B286D65F25203EDF2A1000AB4083B7B9D7FF649AFBBA36AF14944B9FE) · [Code-upload proposal](https://explore.qore.network/tx/717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62) |

In the local demo, **Connect QoreX** opens Diana Pay in the same dashboard. Select **Connect QoreX** on Diana, approve the account, wrap test QOR and choose **Encrypt & send**. The account needs a valid signing window. [Wallet integration guide](https://docs.qorechain.io/qorex/dapp-integration)

**QCAI Stages 1 and 2 require Dashboard sign-in.** The project records these as pending. [Project addresses](docs/NICK.md#qor1-addresses-for-the-project-page) · [Precompile audit and test map](docs/AUDIT.md) · [Festival FAQ](https://build.qorechain.io/faq)

## Build with Fhish

Use encrypted balances for transfers, let an agent pay without granting it a read of the spending limit, or publish a lending decision from an encrypted score. The examples include auctions, payroll, lending, voting and a local two-chain bridge. [Quickstart](https://fhish-qorechain.vercel.app/docs/quickstart/) · [Solidity API](https://fhish-qorechain.vercel.app/docs/fhe/) · [Example projects](examples) · [Use-case guides](docs/use-cases/README.md)

### Run it

Install Rust, Node 22+, pnpm and Foundry. From the repository root:

```sh
pnpm install
(cd packages/contracts && forge build && forge test)
(cd packages/engine && cargo build --release --locked && cargo test --release --locked)
node packages/node/src/e2e.mjs
```

For the interactive local stack, start Docker, run `FHISH_ENABLE_DRILL=1 scripts/docker-up.sh`, then `FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs`. Build and preview with `pnpm --filter @fhish/dashboard build && pnpm --filter @fhish/dashboard preview`. Open the dashboard on port 5190. Stop the stack with `scripts/docker-up.sh down`. [Test inventory](TESTING.md) · [Hosting guide](deploy/README.md)

[Developer docs](https://fhish-qorechain.vercel.app/docs/) · [Documentation index](docs/README.md) · [Test inventory](TESTING.md) · [Performance measurements](docs/PERFORMANCE.md)

## Credits and license

Fhish extends the [MIT-licensed Fhish core](vendor/fhish-core) with QoreChain settlement, bonded challenges and threshold custody. The Rust engine uses Zama tfhe-rs 1.8.2. The Node and browser clients use QoreChain’s PQC and QoreSeal libraries. [Upstream notices](NOTICE.md)

MIT, Copyright (c) 2026 Nivesh Gajengi.
