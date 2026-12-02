# Fhish on QoreChain

Fhish lets QoreChain contracts compute on encrypted values and settles the ML-DSA-87 signed results on Diana.

<video controls preload="metadata" width="560" poster="docs/film/preview.jpg" src="docs/film/fhish.mp4"></video>

<a href="https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view"><img src="docs/film/preview.jpg" alt="Play the 2:58 Fhish demo on Google Drive" width="560"></a>

**[2:58 film in the repository](docs/film/fhish.mp4)** · [Watch on Google Drive](https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view)

**[Open the live app](https://fhish-qorechain.vercel.app/)** · [Hackathon submission](https://build.qorechain.io/p/fhish-on-qorechain) · [Whitepaper (PDF)](docs/whitepaper/fhish-whitepaper.pdf)

## Verify it yourself

| Claim | Evidence | How to re-check |
| --- | --- | --- |
| Diana verified the ML-DSA-87 signature on batch 67. | [Posting transaction](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD?network=testnet) · [RPC readback](docs/proof/screening-diana.json) | Run `node scripts/verify-screening.mjs`. It decodes the six posted leaves, rebuilds the root and calls Diana’s `pqcVerify` with the mined signature. |
| Pay recorded a confidential transfer at block 11,138,365. Its amount is absent from the explorer calldata and events. | [Pay transaction](https://explore.qore.network/tx/0x1886c62132350d16c69844965d956d89ca8fe88904de96ba026ee5e6ab89598b?network=testnet) · [Browser input](docs/proof/signing-stage-pay-diana.json) · [Decoder and amount scan](scripts/verify-screening.mjs) | Open the input. The arguments are recipient, encrypted handle and attestation. The verifier also searches calldata and log bytes for the demo amount in both 8- and 32-byte encodings. |
| A sealed-bid auction revealed the winner and the visitor opened a full refund. | [Round 1 bid](https://explore.qore.network/tx/0x2c6c3e2db9f617f87e9e7cd418fd1ecc13846a44575b30b7c1ce34c807411cc5?network=testnet) · [Committee reveal](https://explore.qore.network/tx/0x5b96aab19ce43eeb74d4c602b14c5c823498e79c389706e5f5f0ca9a1f6b58f3?network=testnet) · [Browser record](docs/proof/apps-browser-diana.json) | Match request 27 to winner index 2 and signers 0 and 2. The browser record includes the refund read in batch 107. |
| The OTC desk filled an encrypted order at block 11,134,102. | [Order 1](https://explore.qore.network/tx/0xdccabf3bf243e5e6eab20267121e62769fdb11cf793bf0bbed2a4a985ff7973a?network=testnet) · [Fill](https://explore.qore.network/tx/0xf473fc92e8b672c8d828d6f6c76f84c493d69c6a1b86b50331daeb905fbf6b75?network=testnet) · [Amount scan](docs/proof/apps-privacy-scan-diana.json) | Follow the maker and demo taker through the fill. Repeat the [transaction scan](docs/proof/README.md#auction-and-trade-demo-records) for both trade sessions and the auction. |
| All ten original Fhish accounts registered ML-KEM-1024 keys in Diana’s native QoreSeal registry. | [Deployer entry](https://api-testnet.qore.host/qorechain/pqc/v1/kem/qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz) · [Ten live matches](docs/proof/screening-diana.json) · [Four custody checks](docs/proof/qoreseal-native-registry.json) | In `nativeKeyInventory`, compare each KEM registration to its REST entry. Each key is 1,568 bytes. Compare the three node fingerprints with their status endpoints. |
| The public watchtower reports replay coverage by posting epoch. | [Live endpoint](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Replay at block 11,109,394](docs/proof/watchtower-epochs-diana.json) | Read the indexed block, replayed leaves, differences and unavailable leaves together. |
| A funded watcher challenged the deliberately wrong result at sequence 103. | [Challenge](https://explore.qore.network/tx/3732C79AB6FF9271D4458C853A1E835866DBB6B316C4980E92B4B8F8100BD071?network=testnet) · [Ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B?network=testnet) | Run `node docs/film/tools/read-ruling.mjs`. The events identify batches 6–8 and the 1.5 test QOR payout. |
| The default contract suite and the fast service checks pass. | [December 2 test output](docs/proof/screening-tests.txt) · [Commands](TESTING.md#fast-checks) | Run the listed commands. The log names each suite, the two production-profile skips and the live Diana checks. |
| npm installs the SDK, Solidity contracts and scaffolder from GitHub release v0.1.0. | [Release assets](https://github.com/nickthelegend/fhish-qorechain/releases/tag/v0.1.0) · [Clean npm install](docs/proof/release-install.txt) | Run the [install command](#install-the-release) in an empty directory, import the SDK and generate a starter. |

[December 2 claims audit](docs/CLAIMS-AUDIT.md) · [Contract and account addresses](#qorechain-addresses) · [Public receipts](https://fhish-qorechain.vercel.app/proof/)

At block 11,109,394 the public watchtower checked all **1,106 posted leaves across 89 Diana batches** with the evaluator for each posting epoch. **1,105 matched, one differed, and zero were unavailable.** The difference was the deliberately wrong addition at sequence 103. A funded watcher challenged it in time. Every finalized leaf matched. Check the reported differences against Diana with `node scripts/challenge-watch.mjs`. [Local monitor output](docs/proof/challenge-watch-diana.json) · [GitHub check history](https://github.com/nickthelegend/fhish-qorechain/actions/workflows/challenge-watch.yml) · [Live watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Before and after, with engine provenance](docs/proof/watchtower-epochs-diana.json) · [Replay instructions](packages/dashboard/src/docs/pages/watchtower.mdx)

In batch 173, a Hando order ran through Cosmos `MsgExecuteEVM` and left 15 operations without Ethereum logs. The watchtower reconstructed sequences 1792–1806 from the native calldata and prior state, verified every executor accumulator transition, and reproduced all 15 posted ciphertext digests with the posting epoch’s Linux evaluator. The live status counts these leaves under `reconstructedFromCalldata`. [Native transaction](https://explore.qore.network/tx/CCFA6F81309140A5645312A31095D9ACAFD2E3154333C6A4AE16857D40404DC2) · [Live watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status)

To check an input proof yourself, use the [public verifier and signed log](docs/COMPAT.md#replay-the-signed-proof-check-log). The [fresh dealer rehearsal](https://explore.qore.network/tx/AB67090C917D182123CA82BCBAC9469CC00FE0E30661807FCF954D0489B9CFD6) used disposable shares and committed its transcript hash to Diana.

Diana finalized the ten stalled operations (sequences 1044–1053) in batch 87 after the deployer transferred 2.0 test QOR to the coprocessor. [Funding receipt](https://explore.qore.network/tx/0287172B207B2AE3B55799F59B727E693211ADCF1641660F3D010AE5FAB2E34D) · [Batch 87](https://fhish-api.201-18-198-162.sslip.io/batch/87)

## Try the apps

Open Pay, Auction or Trade signed out while a sponsored session is available. Pay starts with 0.01 wrapped test QOR. The browser encrypts the amount and holds the keys to open the remaining balance. Auction runs two labelled demo bidders. Trade pairs the visitor with a labelled demo taker. Score accepts new applications from a connected Diana wallet. The Mandate tab links to Hando, which builds on Fhish’s encrypted spending limits. [Pay](https://fhish-qorechain.vercel.app/#/pay) · [Auction](https://fhish-qorechain.vercel.app/#/auction) · [Trade](https://fhish-qorechain.vercel.app/#/trade) · [Dashboard routes](packages/dashboard/src/App.jsx) · [Sponsor availability](https://fhish-demo.201-18-198-162.sslip.io/health)

**Testnet deployment and roadmap.** On Diana, the Fhish team runs the three committee nodes and generated the TFHE key, which keeps the testnet simple to operate. Next on the roadmap are independent operators and a distributed key ceremony. Ciphertexts (LWE), result signatures (ML-DSA-87) and decryption shares (ML-KEM-1024) are post-quantum today. Input validity uses tfhe-rs's standard zero-knowledge proof, and a lattice-based input proof is also on the roadmap. [Custody transcript](docs/proof/dealer-transcript-diana.json) · [Input verifier](docs/proof/input-verifier-diana.json) · [Threat model](docs/THREAT_MODEL.md)

Deposits, payouts, participants and published decisions are visible. The explorer exposes encrypted handles for private transfers. Earlier test reports also published some authorized openings. [Privacy findings](docs/PRIVACY.md) · [Legacy withdrawal receipt](https://explore.qore.network/tx/4EB02A4EC342D990DC9558612889CBEFAA976C86790A635D5AC6B28E52510A39?network=testnet)

## QoreChain tech used

| Kit or feature | How Fhish uses it | Diana evidence |
| --- | --- | --- |
| QoreX wallet · `@qorechain/react`, `@qorechain/qorex-types` | **Connect QoreX** selects its EIP-1193 provider and displays the connected EVM address. The linked Diana payment used the SDK signer. | [Encrypted payment on the same contract, signed by the project SDK](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Wallet integration](packages/dashboard/src/lib/QorexConnect.jsx) |
| QoreX testing · `@qorechain/qorex-wallet-mock`, `@qorechain/qorex-synpress`, Playwright | The official mock signs the wrap and transfer against a local Fhish EVM. The test checks the mined sender, recipient and encrypted output handle. | [Equivalent Diana transfer](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Isolated wallet test](packages/dashboard/test/qorex.spec.mjs) |
| `@qorechain/evm` · EVM payment | The Fhish SDK uses the official viem Diana chain preset. For batch 67 it encrypted a payment, verified the input attestation and sent the call from Alice's listed account. | [Alice’s payment](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) |
| `@qorechain/sdk` · registered ML-DSA keys, hybrid native transactions and scoped EVM windows | The native signer authorizes the coprocessor to call its settlement contract. | [Coprocessor key registration](https://explore.qore.network/tx/B65619EE0B16A52C5BF2723983BFE328C3C5DEF951D4755581432C2CDBFE593B) · [Scoped window](https://explore.qore.network/tx/C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC) |
| `@qorechain/pqc` · Solidity `pqcVerify` | The coprocessor signs input attestations and batch commitments. Settlement checks the signature before accepting leaves. Two committee signatures authorize a withdrawal or fraud ruling. | [Batch 67](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [Withdrawal](https://explore.qore.network/tx/4EB02A4EC342D990DC9558612889CBEFAA976C86790A635D5AC6B28E52510A39) · [Watchtower ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) |
| `@qorechain/qoreseal` · QoreSeal and the encryption key registry | The reader lookup uses the native `x/pqc` ML-KEM-1024 key when its hash matches the request. Fhish's signed EVM binding supplies X25519 and the fallback ML-KEM key. Solidity `pqcKeyStatus` ties that binding to the reader's ML-DSA signer. | [Native registrations and reader lookups](docs/proof/qoreseal-native-registry.json) · [EVM key binding](https://explore.qore.network/tx/15B884B27D393183242B750C1820885AEC9EABDED9C642A324A6DE727347E0C3) · [Delivery confirmation](https://explore.qore.network/tx/48F87FBB9885CEFA4DF9AB10F8E7D9922922A4A065E78C5E9CC380D3EF121F31) |
| `@qorechain/rdk` · ciphertext digest publication | RDK prepares a 736-byte digest payload and a settlement message from the six leaves of a signed batch. The local native module accepted the exact payload. Diana publication requires 10,000 test QOR of rollup stake, 1,000 for an anchorable sidechain layer and fees. Diana's signed simulation returned `rollup not found`. | [Final EVM source batch](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [RDK proof and funding](docs/RDK.md) |
| `@qorechain/mcp` · independent chain reads | The official MCP server verified the hybrid layer on the coprocessor's window. Fhish's MCP server inspects application receipts and Merkle proofs. | [Transaction verified by MCP](https://explore.qore.network/tx/C8C7420421C1DA3E93E87570177DD8386B0153B8740E69D43089CC470F8814CC) · [Run both readers](packages/mcp/README.md) |
| EVM-to-Native cross-VM call and CosmWasm governance | The EVM decision gate recorded application 1’s approval as native receipt 84. The Fhish Wasm upload requires a new approved governance action. | [Cross-VM receipt](https://explore.qore.network/tx/DFC0895B286D65F25203EDF2A1000AB4083B7B9D7FF649AFBBA36AF14944B9FE) · [Code-upload proposal](https://explore.qore.network/tx/717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62) |

In the local demo, **Connect QoreX** opens Diana Pay in the same dashboard. Select **Connect QoreX** on Diana, approve the account, wrap test QOR and choose **Encrypt & send**. The account needs a valid signing window. [Wallet integration guide](https://docs.qorechain.io/qorex/dapp-integration)

**QCAI Stages 1 and 2 require Dashboard sign-in.** The project records these as pending. [Project addresses](docs/NICK.md#qor1-addresses-for-the-project-page) · [Precompile audit and test map](docs/AUDIT.md) · [Festival FAQ](https://build.qorechain.io/faq)

## QoreChain addresses

Core deployments, application contracts and named operator accounts on Diana. Each sponsored auction deploys its own round contract. The EVM address and the qor1 address are two encodings of the same 20 bytes (bech32, prefix `qor`). [Deployment manifest](deployments/diana.json) · [Account list](deployments/diana-accounts.json)

| Role | Contract or account | EVM address (0x) | Native address (qor1) |
|---|---|---|---|
| Core contract | FhishExecutor: encrypted handles, access control, input-attestation check | `0x837f8277c539211ab45316381c61dc2f372a4b76` | [`qor1sdlcya798ys34dznzcupccwu9umj5jmkllqz4n`](https://explore.qore.network/address/qor1sdlcya798ys34dznzcupccwu9umj5jmkllqz4n) |
| Core contract | FhishSettlement: ML-DSA-87 signed batches, bond and challenges | `0xc0f79c4479cc3926334d4a836080e1daade2f1aa` | [`qor1crmec3reesujvv6df2pkpq8pm2k79ud2dv3htf`](https://explore.qore.network/address/qor1crmec3reesujvv6df2pkpq8pm2k79ud2dv3htf) |
| Core contract | FhishCommittee: 2-of-3 decryption committee | `0x9e14ce235494f7c313265bc889d5f3719f4455b8` | [`qor1nc2vug65jnmuxyext0ygn40nwx05g4dch300qd`](https://explore.qore.network/address/qor1nc2vug65jnmuxyext0ygn40nwx05g4dch300qd) |
| Core contract | FhishDecryptionOracle: threshold decryption requests and receipts | `0x02e87d3209d935260d02701a1f1809ae9c0dfae5` | [`qor1qt586vsfmy6jvrgzwqdp7xqf46wqm7h9ta6867`](https://explore.qore.network/address/qor1qt586vsfmy6jvrgzwqdp7xqf46wqm7h9ta6867) |
| Core contract | SealKeyRegistry: ML-KEM-1024 + X25519 delivery keys (pqcKeyStatus) | `0xf158e1dae24bc4102e168c3c460d86b3db00790b` | [`qor179vwrkhzf0zpqtsk3s7yvrvxk0dsq7gtxr06cu`](https://explore.qore.network/address/qor179vwrkhzf0zpqtsk3s7yvrvxk0dsq7gtxr06cu) |
| App contract | ConfidentialQOR: active Pay token (supply cap) | `0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8` | [`qor18e4xf6373055snm5n252d45lh8w0p0xcukd0kg`](https://explore.qore.network/address/qor18e4xf6373055snm5n252d45lh8w0p0xcukd0kg) |
| App contract | ConfidentialQOR (legacy): SpendMandate and the 1 QOR withdrawal | `0x1e5e59ab07bb5f03e453e68a25d6b9aaa36fb6c6` | [`qor1re09n2c8hd0s8eznu69zt44e423kldkxta08al`](https://explore.qore.network/address/qor1re09n2c8hd0s8eznu69zt44e423kldkxta08al) |
| App contract | SpendMandate (example of the primitive used by Hando) | `0x0608542ececbe3e409a9a3e5fc2c2ad6e7815fd1` | [`qor1qcy9gtkwe037gzdf50jlctp26mnczh73gqcehg`](https://explore.qore.network/address/qor1qcy9gtkwe037gzdf50jlctp26mnczh73gqcehg) |
| App contract | EncryptedScore: Score (lender decision on an encrypted score) | `0x8170e1fcc04477a0b3bb7d072670aa61fd3ea189` | [`qor1s9cwrlxqg3m6pvam05rjvu92v87nagvfj3zvpr`](https://explore.qore.network/address/qor1s9cwrlxqg3m6pvam05rjvu92v87nagvfj3zvpr) |
| Example contract | Cash (confidential token) | `0x4328d6ef2306f838849685035facb97461c76c28` | [`qor1gv5ddmerqmur3pyks5p4lt9ew3suwmpg270tll`](https://explore.qore.network/address/qor1gv5ddmerqmur3pyks5p4lt9ew3suwmpg270tll) |
| Example contract | Goods (confidential token) | `0x4b87f9ff67bce2f47c30298006b8cfaf95838e96` | [`qor1fwrlnlm8hn30glps9xqqdwx0472c8r5khcns70`](https://explore.qore.network/address/qor1fwrlnlm8hn30glps9xqqdwx0472c8r5khcns70) |
| Example contract | Native (confidential token) | `0xf2a07dad02f95c18eba09f84c6ad7b76b651150a` | [`qor172s8mtgzl9wp36aqn7zvdttmw6m9z9g2hmlvq7`](https://explore.qore.network/address/qor172s8mtgzl9wp36aqn7zvdttmw6m9z9g2hmlvq7) |
| Example contract | PrivatePayroll | `0x20a8cb6cc3069b6a22cd165b2ee2bf0a590c0b82` | [`qor1yz5vkmxrq6dk5gkdzedjac4lpfvsczuz9eu0fe`](https://explore.qore.network/address/qor1yz5vkmxrq6dk5gkdzedjac4lpfvsczuz9eu0fe) |
| Example contract | ConfidentialOTC | `0x3632c85a0d0020aca75666572d07dde25eee9f43` | [`qor1xcevsksdqqs2ef6kvetj6p7auf0wa86rt8n449`](https://explore.qore.network/address/qor1xcevsksdqqs2ef6kvetj6p7auf0wa86rt8n449) |
| Example contract | ConfidentialOTC (live Trade desk: Native for Cash) | `0x8c5320998871473d48d307f0a7fad79c2ce21bbe` | [`qor133fjpxvgw9rn6jxnqlc207khnskwyxa7xpyj9u`](https://explore.qore.network/address/qor133fjpxvgw9rn6jxnqlc207khnskwyxa7xpyj9u) |
| Example contract | PrivateLending | `0x025e524648acfdbfab79ca92113399474b401afe` | [`qor1qf09y3jg4n7ml2mee2fpzvuega95qxh708wcm0`](https://explore.qore.network/address/qor1qf09y3jg4n7ml2mee2fpzvuega95qxh708wcm0) |
| Example contract | SalaryBandScore | `0x9c42efb27de2a422dbfa3c4a98a8513fb256989f` | [`qor1n3pwlvnau2jz9kl6839f32z387e9dxylwm9uzv`](https://explore.qore.network/address/qor1n3pwlvnau2jz9kl6839f32z387e9dxylwm9uzv) |
| Example contract | PrivateAirdrop | `0x474d0f38248ba36162b9d739ed7fda0385f37648` | [`qor1gaxs7wpy3w3kzc4e6uu76l76qwzlxajgttc9xk`](https://explore.qore.network/address/qor1gaxs7wpy3w3kzc4e6uu76l76qwzlxajgttc9xk) |
| Example contract | MultiLimitMandate | `0xc7cd5c8a8b2fb399edc0d5c763dab7a266908191` | [`qor1clx4ez5t97eenmwq6hrk8k4h5fnfpqv3ln58vv`](https://explore.qore.network/address/qor1clx4ez5t97eenmwq6hrk8k4h5fnfpqv3ln58vv) |
| Example contract | BridgeEscrow | `0x9f2d9ade78b4737a8775ea54acd439403f58e2f5` | [`qor1nuke4hnck3eh4pm4af22e4pegql43ch4t73r5p`](https://explore.qore.network/address/qor1nuke4hnck3eh4pm4af22e4pegql43ch4t73r5p) |
| Example contract | BridgedQOR | `0x10837dfd3151b25235c249f87e1ccefdb9f66877` | [`qor1zzphmlf32xe9ydwzf8u8u8xwlkulv6rhrkqh5d`](https://explore.qore.network/address/qor1zzphmlf32xe9ydwzf8u8u8xwlkulv6rhrkqh5d) |
| Example contract | BridgeWrapper | `0x27ccee85abc03c6f4ed2935746daf6273ba9757b` | [`qor1ylxwapdtcq7x7nkjjdt5dkhkyua6jatmq3p50k`](https://explore.qore.network/address/qor1ylxwapdtcq7x7nkjjdt5dkhkyua6jatmq3p50k) |
| Example contract | SealedAuction | `0xdab1d3d78b59363b8853032dc8e17adbad4e1081` | [`qor1m2ca84uttymrhzznqvku3ct6mwk5uyyp4vl9qv`](https://explore.qore.network/address/qor1m2ca84uttymrhzznqvku3ct6mwk5uyyp4vl9qv) |
| Example contract | SecretTally | `0xc317d94acfa7de15d1be467edc7e5e76950d43f1` | [`qor1cvtajjk05l0pt5d7geldclj7w62s6sl3whgtfe`](https://explore.qore.network/address/qor1cvtajjk05l0pt5d7geldclj7w62s6sl3whgtfe) |
| Compatibility | CompatRuntime (OpenZeppelin confidential-contracts runtime) | `0x78733926a0aacd36fb2fa8d672cd6915bf70e292` | [`qor10penjf4q4txnd7e04rt89ntfzklhpc5ju7096y`](https://explore.qore.network/address/qor10penjf4q4txnd7e04rt89ntfzklhpc5ju7096y) |
| Compatibility | ERC7984MintableBurnable | `0xbf997f37b62cb1d5ff05aefd9ccf14600d03feb1` | [`qor1h7vh7dak9jcatlc94m7eenc5vqxs8l43f0yf34`](https://explore.qore.network/address/qor1h7vh7dak9jcatlc94m7eenc5vqxs8l43f0yf34) |
| Account | Deployer (deploys contracts, funds operators) | `0x3Bbd1B4B1E0A867893B01720718Ac02cd65C1eFE` | [`qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz`](https://explore.qore.network/address/qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz) |
| Account | Coprocessor (posts signed batches, holds the bond) | `0xE4684B2B81e73C4505f0375F10b6a514E9FDf699` | [`qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk`](https://explore.qore.network/address/qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk) |
| Account | Committee node 0 | `0x24658EE3521371945B11B8eFa8e49e1D9bC49736` | [`qor1y3jcac6jzdcegkc3hrh63ey7rkduf9ek036umd`](https://explore.qore.network/address/qor1y3jcac6jzdcegkc3hrh63ey7rkduf9ek036umd) |
| Account | Committee node 1 | `0x2Aa108e51a850D8d51C002d5f8FF4980fB9b37C1` | [`qor192ss3eg6s5xc65wqqt2l3l6fsraekd7pqxlefy`](https://explore.qore.network/address/qor192ss3eg6s5xc65wqqt2l3l6fsraekd7pqxlefy) |
| Account | Committee node 2 | `0x88b794Dafbb6F97b5090305fbD71EC06297a11aF` | [`qor13zmefkhmkmuhk5ysxp0m6u0vqc5h5yd0u5k2e5`](https://explore.qore.network/address/qor13zmefkhmkmuhk5ysxp0m6u0vqc5h5yd0u5k2e5) |
| Account | Automated watchtower challenger | `0x15cB057110137BEa691d551D816FDCF87159100b` | [`qor1zh9s2ugszda756ga25wczm7ulpc4jyqtug8dhr`](https://explore.qore.network/address/qor1zh9s2ugszda756ga25wczm7ulpc4jyqtug8dhr) |
| Account | Watcher (fraud-drill challenger) | `0xA0Abd6f3Ea4ABE83F8002A217bbC3E766666f8e9` | [`qor15z4adul2f2lg87qq9gshh0p7wenxd78f527lzz`](https://explore.qore.network/address/qor15z4adul2f2lg87qq9gshh0p7wenxd78f527lzz) |
| Account | Alice (test user) | `0x5fbBA7f0829E78a31F1fE695244dEeffb9f0159B` | [`qor1t7a60uyzneu2x8clu62jgn0wl7ulq9vmlngcpy`](https://explore.qore.network/address/qor1t7a60uyzneu2x8clu62jgn0wl7ulq9vmlngcpy) |
| Account | Bob (test user) | `0x125144C9C2260C76D2582b729cC4be6c48B49408` | [`qor1zfg5fjwzycx8d5jc9defe397d3ytf9qgeqy7v7`](https://explore.qore.network/address/qor1zfg5fjwzycx8d5jc9defe397d3ytf9qgeqy7v7) |
| Account | Agent (Mandate spender) | `0xd659ea3ba310863A23c97B36F5A6a930658a687D` | [`qor16ev75warzzrr5g7f0vm0tf4fxpjc56ra8urdyn`](https://explore.qore.network/address/qor16ev75warzzrr5g7f0vm0tf4fxpjc56ra8urdyn) |
| Account | Lender (Score) | `0x12A6B47B492998Ac3A1656F8c2E7da53528821E2` | [`qor1z2ntg76f9xv2cwsk2muv9e762dfgsg0zh04wwt`](https://explore.qore.network/address/qor1z2ntg76f9xv2cwsk2muv9e762dfgsg0zh04wwt) |
| Account | Auction seller and app sponsor (VPS) | `0x1b344e80288A2FD68256695F850a6A26379ab44D` | [`qor1rv6yaqpg3ghadqjkd90c2zn2ycme4dzdzdvhln`](https://explore.qore.network/address/qor1rv6yaqpg3ghadqjkd90c2zn2ycme4dzdzdvhln) |
| Account | Demo bidder 1 (VPS) | `0xB4e15bA170bF94E85feF7d2ABc07cf16dDD274Ea` | [`qor1kns4hgtsh72wshl0054tcp70zmwaya82tjatn3`](https://explore.qore.network/address/qor1kns4hgtsh72wshl0054tcp70zmwaya82tjatn3) |
| Account | Demo bidder 2 (VPS) | `0x0d7058B5bce4122e93D0be6280B79fA473f6Fa27` | [`qor1p4c93dduusfzay7she3gpdul53eld738zf5qf3`](https://explore.qore.network/address/qor1p4c93dduusfzay7she3gpdul53eld738zf5qf3) |
| Account | Demo taker (VPS) | `0xd19f1EE3A1Bf40cE7a1bc772bA45a016C06E98e6` | [`qor16x03acaphaqvu7smcaet53dqzmqxax8x7m526f`](https://explore.qore.network/address/qor16x03acaphaqvu7smcaet53dqzmqxax8x7m526f) |

Sponsored demo sessions use disposable accounts, recorded in [the session log](docs/proof/demo-sessions-diana.json).

## Build with Fhish

Use encrypted balances for transfers or publish a lending decision from an encrypted score. The examples include auctions, payroll, lending, voting and a local two-chain bridge. [Quickstart](https://fhish-qorechain.vercel.app/docs/quickstart/) · [Solidity API](https://fhish-qorechain.vercel.app/docs/fhe/) · [Example projects](examples) · [Use-case guides](docs/use-cases/README.md)

**Built on Fhish.** Hando gives an agent an encrypted spending limit that the agent has no read grant for. Fhish supplies the Mandate primitive. Hando uses an encrypted ceiling, `FHE.le` and `FHE.select` on ciphertext, and a committee-sealed receipt. [Mandate example](docs/use-cases/mandate.md) · [Hando repository](https://github.com/nickthelegend/hando) · [Live Hando desk](https://hando-qorechain.vercel.app)

### Install the release

Run this in an npm project with Node 22 or later. The three tarballs come from the tagged release.

```sh
release=https://github.com/nickthelegend/fhish-qorechain/releases/download/v0.1.0
npm install "$release/fhish-sdk-0.1.0.tgz" "$release/fhish-solidity-0.1.0.tgz" "$release/create-fhish-app-0.1.0.tgz" viem
npx --no-install create-fhish-app my-app
cd my-app
npm install "$release/fhish-sdk-0.1.0.tgz" "$release/fhish-solidity-0.1.0.tgz"
```

[Release checksums and install transcript](docs/proof/release-install.txt) · [SDK entry points](packages/sdk/README.md)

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

[MIT License](LICENSE), Copyright (c) 2026 Nivesh Gajengi.
