# Build Before Q-Day: Fhish project page

Each field below is ready to paste into the build.qorechain.io project page, in page order. Every figure links to a proof file in this repo or a live endpoint. The page freezes at the deadline, **December 2, 2026 23:59 UTC**.

| Field | Paste this |
|---|---|
| Project name | Fhish on QoreChain |
| Category | Protocol Builders |
| One-line pitch | Fhish lets QoreChain contracts compute on encrypted values and settles the ML-DSA-87 signed results on Diana. |
| Repository | https://github.com/nickthelegend/fhish-qorechain (public, [MIT](LICENSE)) |
| Live URL | https://fhish-qorechain.vercel.app |
| Video (2:58.6) | https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view · repo copy [docs/film/fhish.mp4](docs/film/fhish.mp4) · [shot review](docs/film/REVIEW.md) |
| Cover image | [docs/shots/featured.jpg](docs/shots/featured.jpg): 1440 × 810 JPG, 16:9, 199 KB. The live landing and its Diana counters. |
| Team | Nivesh Gajengi (GitHub nickthelegend) and Manikanta Srigade. Protocol Builders needs a team of 2 to 4, and both members must finish registration (GitHub, X, QoreX testnet address). |
| Special awards | Best AI-Native Build ([AI_USAGE.md](AI_USAGE.md)) and People's Choice. Regional and Top-Quality awards apply only to projects that win no other prize. |

## Short description

Fhish is a post-quantum FHE coprocessor for QoreChain. Solidity contracts add, compare and select on encrypted `euint64` values through a Zama-style `FHE.sol`. An off-chain tfhe-rs engine evaluates the ciphertexts, and Diana accepts the results only in ML-DSA-87 signed batches that it checks with the `pqcVerify` precompile. A 2-of-3 committee opens results only for authorized readers, sealed to their ML-KEM-1024 key.

## Description (long)

Encrypted apps on a public chain usually store a sealed value and hand it back. Fhish lets a contract compute on that value without anyone decrypting it. It supports add, subtract, compare, select, max and multiply by a public scalar.

Three protocol layers use post-quantum cryptography:
- the TFHE (LWE) ciphertexts themselves, encrypted in the browser;
- settlement: the coprocessor posts results in ML-DSA-87 signed batches, and FhishSettlement verifies each batch with QoreChain's `pqcVerify` precompile;
- decryption: two of three committee nodes each send a signed partial decryption, sealed to the reader's ML-KEM-1024 + X25519 key with QoreSeal. No single node holds the key.

A watchtower re-runs every operation. At block 11,109,394 it had checked 1,106 posted leaves across 89 Diana batches: 1,105 matched, and the one difference was the deliberately wrong addition at sequence 103, which a funded watcher challenged in time. The fraud drill invalidated batches 6–8 and paid the challenger 1.5 QOR. ([watchtower record](docs/proof/watchtower-epochs-diana.json), [live watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status))

Three uses illustrate what developers can build with Fhish.

- **Pay:** confidential QOR. In the batch 89 run, the browser opened the remaining balance from all three nodes' replies 126.987 seconds after the click. ([payment](https://explore.qore.network/tx/CAED7E2C9BBAEC052C38A9E38C1D9D26105E826096B55E46C7E69183379A550C))
- **Mandate** is the spending-limit primitive behind Hando, the separate AI-Agents entry. Hando is an SDK that gives any AI agent a spending limit the agent never knows, built on Fhish. Hando uses an encrypted ceiling, `FHE.le` and `FHE.select` on ciphertext, and a committee-sealed receipt. [Hando repository](https://github.com/nickthelegend/hando) · [Live Hando desk](https://hando-qorechain.vercel.app)
- **Score:** a lender's rule runs on an encrypted credit score, and the lender learns only yes or no.

**Testnet limits.** One operator runs all three committee nodes on one VPS, and a trusted dealer created the TFHE key, so any two nodes together could decrypt. The input-validity proof (tfhe-rs `ProvenCompactCiphertextList`) is pairing-based and has classical security. A quantum attacker could forge input validity, which alone reveals no encrypted data. ([threat model](docs/THREAT_MODEL.md))

## How it's made

- **Engine:** Zama tfhe-rs 1.8.2 with deterministic FFT, so watchtowers reproduce results byte for byte. The LWE key is split 2-of-3 additively, and partial decryptions are smudged.
- **Contracts on QoreChain's EVM:** executor, settlement, committee, decryption oracle and seal-key registry, plus 14 example apps and an OpenZeppelin ERC-7984 compatibility runtime. All are deployed on Diana (addresses below).
- **Services:** a Node coprocessor, three decryption nodes and a watchtower run in Docker. A hosted gateway checks each input proof before its ML-DSA-87 signer attests the input to the executor.
- **Browser:** tfhe WASM encrypts; `@qorechain/qoreseal` and `@qorechain/pqc` open and verify replies.
- **Tests:** the default Foundry profile passed 46 tests and skipped 2. The selected Node checks passed 13 of 13, including the live Diana precompile and the official MCP window check. ([log](docs/proof/claims-tests.txt), [test inventory](TESTING.md))
- **AI use:** Nick directed Claude Code (Claude Opus 5.5) as the build agent, and Codex did a presentation pass. [AI_USAGE.md](AI_USAGE.md) records what each did and how it was checked.
- **Credits:** built on the published MIT Fhish core (Oct 2026), credited and pinned as a submodule. ([NOTICE.md](NOTICE.md))

## Kits and network features

Tick only these; each is named in a dependency file and used in code. [Evidence by kit](README.md#qorechain-tech-used)

- **Kits:** `@qorechain/sdk`, `@qorechain/react`, `@qorechain/evm`, `@qorechain/pqc`, `@qorechain/qoreseal`, `@qorechain/qorex-types`, `@qorechain/qorex-wallet-mock`, `@qorechain/qorex-synpress`, `@qorechain/rdk`, `@qorechain/mcp`.
- **Network features** include Solidity `pqcVerify`, Solidity `pqcKeyStatus`, ML-DSA-87 key registration, hybrid-signed native transactions, **QoreSeal and the encryption key registry**, scoped EVM windows and the EVM-to-Native cross-VM call (native receipt 84). [Four QoreSeal registrations](docs/proof/qoreseal-native-registry.json)
- **Do not tick:** CosmWasm deployment (proposal 62 was rejected) or RDK native publication (it needs 10,000 test QOR in `x/rdk`). The RDK package prepares the payload, but nothing is published on Diana.

## QoreChain addresses

Use the **deployer** for one of the five **Testnet addresses** slots to demonstrate QoreSeal. Copy `qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz`. Ship Weeks checks for a successful `MsgRegisterKEMKey` from a listed address. The deployer also has a matching EVM binding and a mined private-read request. [Live registry record](https://api-testnet.qore.host/qorechain/pqc/v1/kem/qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz) · [Registration receipt](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A7FBD30500447B5DDBBA7B7B77B01D4465D2112EEB6BB2A4C9DD46622AABAC8F) · [Official Ship Weeks check](https://build.qorechain.io/faq#first-qoreseal-key-does-a-fresh-wallet-work)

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

## Still to do on the page (Nick)

1. Check that both members' registrations are complete and that Manikanta has accepted the team invite.
2. Paste the fields above, upload the cover image, add the video link and the qor1 addresses, then press **Check again**.
3. QCAI Stage 1 and Stage 2 need a Dashboard sign-in, so they stay pending.
