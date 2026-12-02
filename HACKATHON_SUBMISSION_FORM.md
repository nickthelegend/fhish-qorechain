# Fhish on QoreChain · submission evidence

The public Protocol Builders entry is the submitted form. This repository companion links its claims to the implementation, Diana transactions and test logs. [Submitted project](https://build.qorechain.io/p/fhish-on-qorechain) · [December 2 claims audit](docs/CLAIMS-AUDIT.md)

| Field | Public evidence |
| --- | --- |
| One-line pitch | Fhish lets QoreChain contracts compute on encrypted values and settles the ML-DSA-87 signed results on Diana. [Batch verification](docs/proof/screening-diana.json) |
| Live app and source | [Diana console](https://fhish-qorechain.vercel.app/) · [Public repository](https://github.com/nickthelegend/fhish-qorechain) · [MIT License](LICENSE) |
| Film and cover | [2:58 film](docs/film/fhish.mp4) · [Google Drive](https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view) · [Export details](docs/film/REVIEW.md) · [1440 × 810 cover](docs/shots/featured.jpg) |
| AI-Native build | The public entry displays the verified AI-Native badge. [Project page](https://build.qorechain.io/p/fhish-on-qorechain) · [AI tools, human direction and checks](AI_USAGE.md) |

## What runs on Diana

Solidity records operations on encrypted handles. The tfhe-rs evaluator performs addition, subtraction, comparison, selection, maximum and multiplication by a public scalar. Settlement verifies ML-DSA-87 signatures on posted results with QoreChain’s `pqcVerify`. For a private read, authorized committee nodes send signed shares in reader-bound ML-KEM-1024 + X25519 envelopes. [Solidity API](packages/contracts/src/FHE.sol) · [Pinned engine](packages/engine/Cargo.toml) · [Signed batch](docs/proof/rdk-diana.json) · [Reader verification](packages/node/src/client.mjs)

| Application | How a judge can use it | Recorded result |
| --- | --- | --- |
| Pay | Start a sponsored session or connect a funded Diana wallet. Keep the tab open for the private read. | The batch 89 browser run opened the remaining balance with three replies 126.987 s after the send click. [Timeline](deploy/demo/proof/latency-diana.json) |
| Auction | Bid against two labelled service-run demo bidders from a sponsored account. | Round 1 revealed winner index 2. The visitor opened the full deposit refund. [Browser record](docs/proof/apps-browser-diana.json) |
| OTC | Offer encrypted size and price to the demo taker from a sponsored account. | Order 1 filled at block 11,134,102. The scan searched nine auction and twelve trade transactions. [Order and fill record](docs/proof/apps-browser-diana.json) · [Scan](docs/proof/apps-privacy-scan-diana.json) |
| Mandate | Open the Hando desk from the Mandate tab. SpendMandate supplies the underlying spending-limit example. | The settlement and read-permission tests distinguish the owner and the spending agent. [Contract](packages/contracts/src/examples/SpendMandate.sol) · [Test transcript](docs/proof/screening-tests.txt) · [Hando](https://hando-qorechain.vercel.app) |
| Score | Inspect existing verdicts signed out. Connect a Diana wallet to submit new encrypted features. | Application 1 was approved and 2 declined. The public score field holds an encrypted handle. [Dashboard](packages/dashboard/src/App.jsx) · [Decisions](docs/proof/screening-diana.json) |

**Testnet deployment and roadmap.** On Diana, the Fhish team runs the three committee nodes and generated the TFHE key, which keeps the testnet simple to operate. Next on the roadmap are independent operators and a distributed key ceremony. Ciphertexts (LWE), result signatures (ML-DSA-87) and decryption shares (ML-KEM-1024) are post-quantum today. Input validity uses tfhe-rs's standard zero-knowledge proof, and a lattice-based input proof is also on the roadmap. [Custody transcript](docs/proof/dealer-transcript-diana.json) · [Input verifier](docs/proof/input-verifier-diana.json) · [Threat model](docs/THREAT_MODEL.md)

## How it was checked

The watchtower compared 1,106 posted leaves across 89 batches at block 11,109,394. The difference at sequence 103 was the deliberately wrong addition. The committee invalidated batches 6–8 and the contract paid the challenger 1.5 test QOR. [Epoch replay](docs/proof/watchtower-epochs-diana.json) · [Ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B?network=testnet) · [Live watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status)

The submitted test count refers to the earlier default Foundry run (46 passed, 2 skipped) and a selection of 13 Node tests. The December 2 UTC run adds coverage for refill quotas and the signed proof log. [Submission-era transcript](docs/proof/claims-tests.txt) · [New test transcript](docs/proof/screening-tests.txt) · [Commands](TESTING.md#fast-checks)

## Kits and network features

The SDK uses the Diana viem preset, QoreChain PQC and QoreSeal. The dashboard integrates QoreX, with the official mock and Synpress in the local wallet tests. The project uses the native SDK for hybrid signing and scoped EVM windows, RDK to encode batch data, and the official MCP to verify window signatures. A Diana gate recorded native receipt 84. Native RDK publication requires rollup and layer stake, and deployment of the custom Wasm payout requires governance approval. [Kits and their evidence](README.md#qorechain-tech-used) · [Native receipt](cross-vm/diana.json) · [RDK record](docs/RDK.md) · [Proposal 62](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62)

## QoreChain addresses

All ten original roles registered ML-KEM-1024 keys. The screening readback matches each registration message to its registry entry. The separate custody record checks the deployer and three committee nodes. [All ten registrations](docs/proof/screening-diana.json) · [Four native registrations](docs/proof/qoreseal-native-registry.json) · [Deployer entry](https://api-testnet.qore.host/qorechain/pqc/v1/kem/qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz)

Each EVM address and its qor1 form below encode the same 20 bytes. [Deployment manifest](deployments/diana.json) · [Account list](deployments/diana-accounts.json)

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

Sponsored demo sessions use disposable accounts, recorded in [docs/proof/demo-sessions-diana.json](docs/proof/demo-sessions-diana.json). They are not listed on the page.
