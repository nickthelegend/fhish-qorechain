# Submission handoff

ZK input proofs are live on Diana. For judging, the gateway and public verifier can recheck the accepted payment, replay and unsigned input. [Verifier transcript](proof/input-verifier-diana.json) · [Accepted payment](https://explore.qore.network/tx/C7860D4AA87593D6A799AA4E0941529678FCE567C8424A20A2A66FFECB5425E5) · [Cross-account rejection](https://explore.qore.network/tx/CBE55D9F703A2680076B16C54B7365E1C26DED185FD744A1DF8CFAE580EA0367) · [Unsigned-input rejection](https://explore.qore.network/tx/A6EAFAD61976432300917729CF2BD23B0E7D7001781ABE5BE9ED5A515AA9DA4C)

Diana finalized the ten stalled operations (sequences 1044–1053) in batch 87 after the deployer transferred 2.0 test QOR to the coprocessor. [Funding receipt](https://explore.qore.network/tx/0287172B207B2AE3B55799F59B727E693211ADCF1641660F3D010AE5FAB2E34D) · [Batch 87](https://fhish-api.201-18-198-162.sslip.io/batch/87)

**December 1 service handoff.** SSH and HTTPS recovered after the VPS reboot. The hosted verifier accepted a new browser-generated proof, and Diana mined the signed-out payment at block 11,103,359. [Post-reboot payment](https://explore.qore.network/tx/F5BB90927FBA63FCAEAED1750777B516D4CE6844447325D9EBEE8F7F23320E40)

The dedicated VPS signer is funded and the first refill is confirmed. From December 2 through 15 it targets three ready Pay accounts, with a 12-grant UTC daily cap and a 2 test QOR reserve. The old Mac LaunchAgent remains disabled. [First refill](https://explore.qore.network/tx/66A3988658E89707FCBC69BE4C2867EE2CDFDD0D094C04321D519BFCA0FB3085) · [Refill status and recovery](DEPLOY.md#sponsored-demo-refill-on-the-vps)

For judging, open **Pay**, choose **Try it without a wallet**, start a sponsored session and enter an amount from the 0.01 wrapped test QOR balance. Select **Encrypt & send** and keep the tab open through settlement to read the remaining balance. To pay a different recipient from your own funds, connect QoreX on Diana, scope the window to the active token and wrap test QOR. A private read also needs the oracle and the recipient’s registered seal identity. [Open Pay](https://fhish-qorechain.vercel.app/#/pay) · [Verify an existing receipt](https://fhish-qorechain.vercel.app/payment/)

After the worker rollout, the hosted Pay form finalized a fresh 375 px transfer in batch 72 and a fresh 1440 px transfer in batch 73. Bob verified three signed replies and a one-micro-QOR balance increase for each. The watchtower reproduced all 24 leaves across the two batches. [Mobile receipt](https://explore.qore.network/tx/2C1841D79197833BB292C7DD9755FFD3740CCA84CF772294B0354E8B5280F295) · [Desktop receipt](https://explore.qore.network/tx/C3D9904603CC53E00DD1B47A487776081CCC9FBD809B98DC6AB585800FC648B4) · [Payment evidence](proof/hosted-payments-worker-update.json)

The three decryption nodes use different host accounts, containers and sealed bundles on one team-administered VPS. Moving node 2 onto its own physical host requires a second always-on machine provisioned for this committee and a custody handoff. Keeping any one host below the two-share threshold requires three hosts, one per share. The public watchtower replays every batch, including invalidated history, and reports digest differences and missing inputs. [Live watchtower status](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Custody evidence](proof/operator-users-diana.json) · [Anchored dealer transcript](proof/dealer-anchor-diana.json)

The original deployment inventory predates the live OTC desk and per-round auctions. See the [December 2 code and address readback](proof/screening-diana.json). Pay uses the supply-capped ConfidentialQOR deployed at block 11,079,044. SpendMandate and the original payment receipts reference the older token. Fourteen scenarios passed, including a fraud challenge that invalidated three batches and paid the challenger 1.5 QOR. The bridge round trip still needs a second live network. [Committee ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) · [Live run evidence](proof/diana-e2e.json)

The deployer received 100 test QOR and funded the nine other roles at Diana block 11,050,314. All ten original role accounts have matching native ML-KEM and possession-proven signing registrations. [Twenty key matches](proof/screening-diana.json) · [Deployer and committee custody checks](proof/qoreseal-native-registry.json) · [Funding transaction](https://explore.qore.network/tx/FDEE3DA64534BA644886ED3DCDEBF6A7617AC0EBA4EE9B30F92A92272DC5F620)

The [submitted Protocol Builders project](https://build.qorechain.io/p/fhish-on-qorechain) links the public repository, demo and film. [Project form](../HACKATHON_SUBMISSION_FORM.md) · [Film plan](FILM.md)

Install the [v0.1.0 release archives with npm](../README.md#install-the-release). Diana rejected CosmWasm upload proposal 62 when voting closed on December 1 with zero voting weight. Uploading the module requires a new approved governance action. [Final governance result](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62)

**BLOCKED — native RDK publication.** Request a fest testnet grant sufficient for the 10,000 QOR `x/rdk` creation stake, 1,000 QOR `x/multilayer` sidechain stake and fees for the listed coprocessor (`qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk`). Batch 67 is final on Diana EVM. Its signed native simulation reached the missing-rollup check. [RDK readback and operator commands](RDK.md)

**BLOCKED — QCAI sign-in.** Open AI Audit in the signed-in Dashboard and select Ethereum (EVM/Solidity) for both stages. The contract calls and tests are mapped for the reviewer. [Audit record](AUDIT.md)

## qor1 addresses for the project page

Select Testnet in the explorer. These are the ten project accounts.

| Role | Diana account |
|---|---|
| deployer | [`qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz`](https://explore.qore.network/address/qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz) |
| coprocessor | [`qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk`](https://explore.qore.network/address/qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk) |
| node0 | [`qor1y3jcac6jzdcegkc3hrh63ey7rkduf9ek036umd`](https://explore.qore.network/address/qor1y3jcac6jzdcegkc3hrh63ey7rkduf9ek036umd) |
| node1 | [`qor192ss3eg6s5xc65wqqt2l3l6fsraekd7pqxlefy`](https://explore.qore.network/address/qor192ss3eg6s5xc65wqqt2l3l6fsraekd7pqxlefy) |
| node2 | [`qor13zmefkhmkmuhk5ysxp0m6u0vqc5h5yd0u5k2e5`](https://explore.qore.network/address/qor13zmefkhmkmuhk5ysxp0m6u0vqc5h5yd0u5k2e5) |
| user_alice | [`qor1t7a60uyzneu2x8clu62jgn0wl7ulq9vmlngcpy`](https://explore.qore.network/address/qor1t7a60uyzneu2x8clu62jgn0wl7ulq9vmlngcpy) |
| user_bob | [`qor1zfg5fjwzycx8d5jc9defe397d3ytf9qgeqy7v7`](https://explore.qore.network/address/qor1zfg5fjwzycx8d5jc9defe397d3ytf9qgeqy7v7) |
| watcher | [`qor15z4adul2f2lg87qq9gshh0p7wenxd78f527lzz`](https://explore.qore.network/address/qor15z4adul2f2lg87qq9gshh0p7wenxd78f527lzz) |
| agent | [`qor16ev75warzzrr5g7f0vm0tf4fxpjc56ra8urdyn`](https://explore.qore.network/address/qor16ev75warzzrr5g7f0vm0tf4fxpjc56ra8urdyn) |
| lender | [`qor1z2ntg76f9xv2cwsk2muv9e762dfgsg0zh04wwt`](https://explore.qore.network/address/qor1z2ntg76f9xv2cwsk2muv9e762dfgsg0zh04wwt) |

### Deployed contracts

These addresses identify the deployed contracts in the same native address format used by the project form.

| Contract instance | qor1 address |
|---|---|
| FhishExecutor | [`qor1sdlcya798ys34dznzcupccwu9umj5jmkllqz4n`](https://explore.qore.network/address/qor1sdlcya798ys34dznzcupccwu9umj5jmkllqz4n) |
| FhishCommittee | [`qor1nc2vug65jnmuxyext0ygn40nwx05g4dch300qd`](https://explore.qore.network/address/qor1nc2vug65jnmuxyext0ygn40nwx05g4dch300qd) |
| FhishSettlement | [`qor1crmec3reesujvv6df2pkpq8pm2k79ud2dv3htf`](https://explore.qore.network/address/qor1crmec3reesujvv6df2pkpq8pm2k79ud2dv3htf) |
| SealKeyRegistry | [`qor179vwrkhzf0zpqtsk3s7yvrvxk0dsq7gtxr06cu`](https://explore.qore.network/address/qor179vwrkhzf0zpqtsk3s7yvrvxk0dsq7gtxr06cu) |
| FhishDecryptionOracle | [`qor1qt586vsfmy6jvrgzwqdp7xqf46wqm7h9ta6867`](https://explore.qore.network/address/qor1qt586vsfmy6jvrgzwqdp7xqf46wqm7h9ta6867) |
| ConfidentialQOR (active, supply cap) | [`qor18e4xf6373055snm5n252d45lh8w0p0xcukd0kg`](https://explore.qore.network/address/qor18e4xf6373055snm5n252d45lh8w0p0xcukd0kg) |
| ConfidentialQOR (original) | [`qor1re09n2c8hd0s8eznu69zt44e423kldkxta08al`](https://explore.qore.network/address/qor1re09n2c8hd0s8eznu69zt44e423kldkxta08al) |
| SpendMandate | [`qor1qcy9gtkwe037gzdf50jlctp26mnczh73gqcehg`](https://explore.qore.network/address/qor1qcy9gtkwe037gzdf50jlctp26mnczh73gqcehg) |
| EncryptedScore | [`qor1s9cwrlxqg3m6pvam05rjvu92v87nagvfj3zvpr`](https://explore.qore.network/address/qor1s9cwrlxqg3m6pvam05rjvu92v87nagvfj3zvpr) |
| Cash | [`qor1gv5ddmerqmur3pyks5p4lt9ew3suwmpg270tll`](https://explore.qore.network/address/qor1gv5ddmerqmur3pyks5p4lt9ew3suwmpg270tll) |
| Goods | [`qor1fwrlnlm8hn30glps9xqqdwx0472c8r5khcns70`](https://explore.qore.network/address/qor1fwrlnlm8hn30glps9xqqdwx0472c8r5khcns70) |
| Native | [`qor172s8mtgzl9wp36aqn7zvdttmw6m9z9g2hmlvq7`](https://explore.qore.network/address/qor172s8mtgzl9wp36aqn7zvdttmw6m9z9g2hmlvq7) |
| PrivatePayroll | [`qor1yz5vkmxrq6dk5gkdzedjac4lpfvsczuz9eu0fe`](https://explore.qore.network/address/qor1yz5vkmxrq6dk5gkdzedjac4lpfvsczuz9eu0fe) |
| ConfidentialOTC | [`qor1xcevsksdqqs2ef6kvetj6p7auf0wa86rt8n449`](https://explore.qore.network/address/qor1xcevsksdqqs2ef6kvetj6p7auf0wa86rt8n449) |
| PrivateLending | [`qor1qf09y3jg4n7ml2mee2fpzvuega95qxh708wcm0`](https://explore.qore.network/address/qor1qf09y3jg4n7ml2mee2fpzvuega95qxh708wcm0) |
| SalaryBandScore | [`qor1n3pwlvnau2jz9kl6839f32z387e9dxylwm9uzv`](https://explore.qore.network/address/qor1n3pwlvnau2jz9kl6839f32z387e9dxylwm9uzv) |
| PrivateAirdrop | [`qor1gaxs7wpy3w3kzc4e6uu76l76qwzlxajgttc9xk`](https://explore.qore.network/address/qor1gaxs7wpy3w3kzc4e6uu76l76qwzlxajgttc9xk) |
| MultiLimitMandate | [`qor1clx4ez5t97eenmwq6hrk8k4h5fnfpqv3ln58vv`](https://explore.qore.network/address/qor1clx4ez5t97eenmwq6hrk8k4h5fnfpqv3ln58vv) |
| BridgeEscrow | [`qor1nuke4hnck3eh4pm4af22e4pegql43ch4t73r5p`](https://explore.qore.network/address/qor1nuke4hnck3eh4pm4af22e4pegql43ch4t73r5p) |
| BridgedQOR | [`qor1zzphmlf32xe9ydwzf8u8u8xwlkulv6rhrkqh5d`](https://explore.qore.network/address/qor1zzphmlf32xe9ydwzf8u8u8xwlkulv6rhrkqh5d) |
| BridgeWrapper | [`qor1ylxwapdtcq7x7nkjjdt5dkhkyua6jatmq3p50k`](https://explore.qore.network/address/qor1ylxwapdtcq7x7nkjjdt5dkhkyua6jatmq3p50k) |
| SealedAuction | [`qor1m2ca84uttymrhzznqvku3ct6mwk5uyyp4vl9qv`](https://explore.qore.network/address/qor1m2ca84uttymrhzznqvku3ct6mwk5uyyp4vl9qv) |
| SecretTally | [`qor1cvtajjk05l0pt5d7geldclj7w62s6sl3whgtfe`](https://explore.qore.network/address/qor1cvtajjk05l0pt5d7geldclj7w62s6sl3whgtfe) |
