# Submission handoff

For judging, open the payment page and choose **Check receipts on Diana**. Then open the console to verify a posted result against settlement. The gateway’s health endpoint reports the current EVM block. [Verify a payment](https://fhish-qorechain.vercel.app/payment/) · [Dashboard](https://fhish-qorechain.vercel.app/) · [Docs](https://fhish-qorechain.vercel.app/docs/) · [Gateway](https://fhish-api.201-18-198-162.sslip.io/health)

For a fresh transfer, connect a funded Diana wallet to Pay, wrap test QOR on the active token, then encrypt and send. The signing window must cover the active token. A private read requires the oracle and the recipient’s registered seal identity. The VPS runs the coprocessor and three isolated nodes. Each holds its own sealed share bundle. Three dedicated Unix users run the nodes in separate containers on one VPS. One team administers all three. [Open Pay](https://fhish-qorechain.vercel.app/#/pay) · [Browser evidence](../TESTING.md#public-diana-demo) · [Custody audit](PRIVACY.md)

Headless Chrome sent fresh payments on the capped token at 375 px and 1440 px. The transfers finalized in batches 57 and 58, and the recipient verified all three signed replies for each payment. [375 px receipt](https://explore.qore.network/tx/6CA458A381F9EC92B6472F172B52F2CCF8A35284CC0131DB61B1331F362B4F88) · [1440 px receipt](https://explore.qore.network/tx/DA29FAE1DBE7A933295160AF309430BE7788BC018E2421C09CB78130E0F2BC03) · [Public transcript](https://fhish-qorechain.vercel.app/proof/hosted-payments-capped.json)

Fhish has 23 deployed contract instances on Diana, including the original token. Pay uses the supply-capped ConfidentialQOR deployed at block 11,079,044. SpendMandate and the original payment receipts reference the older token. Fourteen scenarios passed, including a fraud challenge that invalidated three batches and paid the challenger 1.5 QOR. The bridge round trip still needs a second live network. [Committee ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B) · [Live run evidence](proof/diana-e2e.json)

The deployer received 100 test QOR and funded the nine other roles at Diana block 11,050,314. All ten accounts registered their signing and encryption keys. [Funding transaction](https://explore.qore.network/tx/FDEE3DA64534BA644886ED3DCDEBF6A7617AC0EBA4EE9B30F92A92272DC5F620)

Nick and Manikanta each need a registered fest profile. The Build Before Q-Day project page freezes on December 2, 2026 at 23:59 UTC. The entry needs a public MIT repository and a recorded film of at most three minutes. [Project form](../HACKATHON_SUBMISSION_FORM.md) · [Film plan](FILM.md)

**BLOCKED** — npm publication waits for Nick. Uploading the CosmWasm module on Diana needs governance approval. [Governance proposal](cosmos/DEPLOY.md)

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
