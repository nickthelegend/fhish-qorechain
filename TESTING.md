# Testing

## Diana input declaration and no-wallet receipt

Using the proven bytes from the archived input-verifier payment, curl received HTTP 400 for a missing scheme and for `legacy` through both the direct Diana gateway and the Vercel proxy. The same input declared as `fhish-tfhe-zkv2-1` received HTTP 200 on both, with the original handle and ciphertext digest. Journal entries 17 and 18 record the positive checks. The receipt reader traces the original withdrawal to inputs 26 and 33 under the earlier attestation policy. Batch 89 records the pairing-based proof policy for amount input 1060. [Signed verification record](https://fhish-qorechain.vercel.app/api/fhish/proof-checks/17) · [Receipt JSON](https://fhish-qorechain.vercel.app/payment/transaction.json) · [Batch 89 timings](deploy/demo/proof/latency-diana.json)

## Automated challenger

The local devchain fraud drill passed for both the independent CLI watcher and the Actions submission path. The latter detected the corrupted maximum at sequence 3, simulated the 0.5 QOR challenge with no transaction, mined the same call at block 22, and observed the committee invalidate the batch. The watcher received the 2 QOR coprocessor bond less gas. All three operations matched after repair. Reproduce with `scripts/privacy/locked.sh node --test --test-name-pattern='automated challenger|^watchtower$' packages/node/test/production/stack.test.mjs`. Both the GitHub manual dry-run and submission-enabled check passed on Diana. [Dry-run job](https://github.com/nickthelegend/fhish-qorechain/actions/runs/46759064800) · [Submission-enabled job](https://github.com/nickthelegend/fhish-qorechain/actions/runs/46759263159)

The Diana dry-run checked 1,112 leaves across 90 batches and found only the already-challenged historical drill. [Local submission evidence](docs/proof/automated-challenge-local.json) · [Diana dry-run](docs/proof/challenge-watch-diana.json)


## Pay refill schedule from December 2, 2026 UTC

Pay had no ready account until the December 6 refill. The schedule now starts on December 2 with two accounts, then one per UTC day through December 15, 15 accounts in all. Each receives up to 0.315 test QOR, and the worst-case refill fee is 0.040 QOR. The total of 5.325 QOR fits the refill wallet's 5.386192 QOR. The separate settlement grant is dropped, because each account's unspent gas already returns to the coprocessor. A 1440 px signed-out Chrome session then paid from the first new account at block 11,134,662. It verified batch 114 and opened the remaining balance with nodes 0, 1 and 2. Two accounts per day would need about 4.5 more test QOR. The deployer holds 1.6 QOR, below the 3 QOR floor, so it sent nothing. [Schedule](deploy/demo/budget.mjs) · [Browser record](docs/proof/pay-refill-dec2-diana.json) · [First refill](https://explore.qore.network/tx/A6C2726147FCA31723EBD44B870ED6CA8152B74EC33201548625515E45FA4B0F)

## Sponsored Auction and Trade tabs · December 2, 2026 UTC

`node deploy/web/apps-session.mjs docs/proof/apps-browser-diana.json [auction|trade]` opens the production tab in a fresh headless Chrome context with no wallet provider, claims one real sponsored session and drives it to the opened result. It checks the 44 px start control and horizontal overflow at 1440 and 375 px, and saves screenshots of the same live page at both widths for each stage. [Runner](deploy/web/apps-session.mjs) · [Screenshots](docs/proof/apps/)

| Flow | Result on Diana | Timing |
| --- | --- | --- |
| Auction, round 1 | Bid 0.005458 QOR sealed at block 11,133,634 against two demo bids. Nodes 0 and 2 revealed demo bidder 2 (request 27, batch 106). The browser opened the full 0.01 QOR refund from batch 107 with nodes 0, 1 and 2. | 111 s to bid entry, 300-block bidding window, 129 s close to reveal (about 90 s of it waiting for node gas), 125 s reveal to refund |
| Trade, order 1 | 0.006421 QOR offered for 17.560284 Cash. The demo taker filled at block 11,134,102 under its sealed 25 Cash limit. The browser opened 17.560284 Cash and 0.003579 QOR. | 36 s to ready, 27 s order to fill, 174 s fill to both openings |
| Trade, order 0 (Node client) | 0.004321 QOR for 12.345678 Cash, filled. Opened 12.345678 Cash and 0.005679 QOR with nodes 0, 1 and 2. | First run, before the tab release. A wrong input binding on the taker's limit was fixed during the run. |

`node scripts/privacy/apps-scan.mjs docs/proof/apps-privacy-scan-diana.json docs/proof/apps-browser-diana.json docs/proof/apps-api-trade-diana.json` searched 21 transactions for each plaintext as an 8-byte and a 32-byte word at every byte offset. It found 0 occurrences. Its positive control found the public deposit in the auction's deploy calldata. [Scan output](docs/proof/apps-privacy-scan-diana.json)

The over-limit trade path, where nothing moves, and a visitor win with lot collection were not exercised live. The local scenario harness covers both: an underfunded quote changes neither wallet, and the winning bidder collects the lot. [Auction and OTC scenarios](packages/node/src/usecases/scenarios.mjs#L112)

## Settlement recovery · December 2, 2026 IST

Diana finalized the ten stalled operations (sequences 1044–1053) in batch 87 after the deployer transferred 2.0 test QOR to the coprocessor. [Funding receipt](https://explore.qore.network/tx/0287172B207B2AE3B55799F59B727E693211ADCF1641660F3D010AE5FAB2E34D) · [Batch 87](https://fhish-api.201-18-198-162.sslip.io/batch/87)

At Diana block 11,108,446 the deployer held 20.3908726375 test QOR and the coprocessor held 0.284650825. The hybrid-signed bank send succeeded at block 11,108,458 with a 0.023174 QOR fee. The worker status advanced from 87 to 88 posted batches. Batch 87 landed at block 11,108,462 and reached its finality height of 11,108,522. The 3,120,000 gas limit at 132.5 gwei required 0.4134 QOR upfront. The receipt charged 1,560,000 gas at 112.5 gwei, or 0.1755 QOR, leaving 2.109150825 QOR on the coprocessor.

After the contract returned final for batch 87, a fresh 1440 px Chromium session opened production Pay with no injected wallet and submitted one sponsored payment. Diana mined it at block 11,108,536. The browser verified its final Merkle proof in batch 88, requested the private read at block 11,108,607 and opened the expected remaining balance with signed replies from nodes 0, 1 and 2. An independent RPC call to `verifyResult` accepted the same handle, digest and Merkle path. [Payment](https://explore.qore.network/tx/FBAFFA4F34507BD4630D958DB9BC1EB5FDFA406D71F437878C72056292EAC02C) · [Private read](https://explore.qore.network/tx/580093CC70E9894C3012586D58356A05D70FEB215F419A41B4E3D454C703BD8B) · [Browser record](docs/proof/settlement-recovery-payment-diana.json)

### Judging refill budget

Only the settlement amount in the VPS budget module changed. The refill worker restarted at 21:05:28 UTC on December 1. Its running container read back 104,545 uqor per refill and a ten-day reserve of 5,295,450 uqor. The 21:05:31 heartbeat reported healthy with 5.386192 QOR, leaving 0.090742 QOR above the reserve. All four refill tests passed and the public verifier rechecked the preview at its original rate.

The fresh six-operation payment batch cost 0.172800 QOR (1,536,000 gas), with 0.407040 QOR required upfront. The three-operation preparation batch 84 cost 0.170775 QOR. The original preview session returned 0.099978 QOR to the coprocessor. At those rates, a judging day with one preparation and one payment draws 0.139052 QOR from the coprocessor balance after its 0.104545 QOR refill and reimbursement. Starting from the observed 2.036346825 QOR after batch 88, ten such days leave roughly 0.646 QOR. Extra batches, higher gas prices or missed reimbursements consume that margin. [Preparation batch](https://fhish-api.201-18-198-162.sslip.io/batch/84) · [Payment batch](https://fhish-api.201-18-198-162.sslip.io/batch/88) · [Preview reimbursement](https://explore.qore.network/tx/40450F2D3B2D257ABDB667DCAE66D53B6663B1FFF1DF1ACDF40378E1DA9EDAC9)

The measured fees exceed what the refill wallet can pay each day on its own. The setting uses the largest whole-micro-QOR amount allowed by the existing lifetime budget: reserve 0.100 QOR for registration from 5.925 QOR, divide the remainder among 11 grants, then deduct 0.375 QOR for each account and 0.050 QOR for its maximum refill fee. The ten remaining grants fit the live balance even at the fee cap. [Budget](deploy/demo/budget.mjs)

## Diana public verification release · December 1, 2026 UTC

ZK input proofs are live on Diana. The three recorded cases cover an accepted payment, a rejected cross-account replay and a rejected unsigned input. The public journal starts with fresh checks of those proof bytes. Independent verification reproduced its three signed verdicts. [Input-proof transcript](docs/proof/input-verifier-diana.json) · [Three chain receipts](#live-browser-input-proofs-on-diana) · [Signed checkpoint](docs/proof/proof-checkpoint-diana.json)

| Check | Observed result |
| --- | --- |
| Public replay | Starting with an empty data directory on a separate machine, the watcher fetched the evaluation key and all 787 distinct ciphertexts across 87 posted batches. It matched all 69 leaves in final batches 84–86 using the public evaluator. [Replay evidence](docs/proof/public-replay-diana.json) |
| Rehearsal | All three recipients opened their own bundle and each rejected the other two. The dealer exited and its temporary directory was removed. Diana recorded the transcript digest at height 11,105,359. The production key set continues to serve existing ciphertexts. [Transcript](docs/proof/dealer-rehearsal-diana.json) · [Anchor](docs/proof/dealer-rehearsal-anchor-diana.json) |
| Production site | Vercel deployed the prebuilt output from `047ad2b` to production. Chromium checked all 45 docs pages at 375 and 1440 px. The six Diana service checks passed at both widths. The reader collected 637 code samples, the snippet checker compiled all 497 unique ABI methods, and the link checker validated 191 HTTP resources with zero failures. The hosted CLI and public evidence files matched their release inputs byte for byte. [Production deployment](https://fhish-qorechain-d678vyyat-nicolas-projects-f497bb7f.vercel.app) |
| Contract and application regressions | The ordinary Foundry run passed 46 tests. Production passed four Foundry tests and twelve Node tests. Both wallet browser tests, the browser proof and domain checks, all eleven standalone examples, in-process end-to-end, privacy checks and the EVM and Native cross-VM suites passed. The original development key epoch passed all five upstream compatibility scenarios. |
| Reproducible verification | Two clean Linux ARM64 builds produced the same Rust executable. Both SHA-256 digests were `0f782a74c038bfa42e22ef47ef574f8458ec93ef6049de5e07a463212a1b4f60`. The rebuilt engine passed nine Rust tests. The standalone CLI verified the live log against this engine and the anchored checkpoint. Its independently rebuilt JavaScript bundle matched the hosted SHA-256 `434439f8e8f79a1ccc3d9dd7674a4bd66ec2f99586fb753f8f3e4bc248a858ae`. [Reproduce both builds](docs/COMPAT.md#replay-the-signed-proof-check-log) |
| Proof-enabled applications | All five upstream compatibility scenarios passed on a fresh proof-enabled devchain in 102.6 seconds. The Chromium case checked domain binding at the gateway and the EVM. |
| Isolated Docker stack | All 38 steps passed in 587.2 seconds on the workstation. The coprocessor evaluated 616 operations. After the fraud ruling and repair, a fresh scan matched all 81 operations. The devchain accepted all 128 precompile signature checks. |

## Claims-audit production release · December 2, 2026 IST

Vercel reported the production deployment ready with `fhishRevision=33857887600c5d12c60f051145ba7762f53e31f8`. The dashboard was built from that Git revision with the Diana release settings. The static files from `vercel build --prod` matched the staged dashboard and evidence files byte for byte before deployment with the committed Vercel routes and `vercel deploy --prod --prebuilt`. [Deployment](https://fhish-qorechain-25arrb2m3-nicolas-projects-f497bb7f.vercel.app) · [Production alias](https://fhish-qorechain.vercel.app/)

Chromium loaded `/`, `/#/pay` and `/docs/` at 375 and 1440 px on the production alias. All six loads had zero console errors, uncaught page errors or horizontal overflow. The landing page showed the score handle, single-operator custody, public withdrawal and local two-VM wording. Pay showed the signed-out sponsored session entry point. The docs described the operator quorum and the recorded Diana opening in Node.

The production proxy and direct hosted relayer returned matching executor, settlement, input proof scheme and input key hash. Proxied health reported Diana chain 9800 at block 11,104,361. The release check also verified payment receipts at both widths, a final Merkle proof against the settlement contract, and Diana status from the coprocessor and all three nodes. [Proxied status](https://fhish-qorechain.vercel.app/api/fhish/status) · [Hosted relayer](https://fhish-api.201-18-198-162.sslip.io/status)

## Live browser input proofs on Diana

| Check | Hosted verifier and Diana result |
|---|---|
| Fresh payment | Chromium fetched the pinned CRS and generated an 18,810-byte proven uint64 list. Diana accepted the transfer at block 11,097,398. The recipient checked final Merkle inclusion in batch 83 and privately confirmed the balance increase. [Payment receipt](https://explore.qore.network/tx/C7860D4AA87593D6A799AA4E0941529678FCE567C8424A20A2A66FFECB5425E5) |
| Same proof, second account | The gateway returned HTTP 400 for the original proof bytes with the other account. The second account submitted the original transfer calldata. The transaction reverted at block 11,097,491 with `BadInputHandle()`. [Replay receipt](https://explore.qore.network/tx/CBE55D9F703A2680076B16C54B7365E1C26DED185FD744A1DF8CFAE580EA0367) |
| Ordinary ciphertext | The gateway returned HTTP 400 for a serialized ordinary compact list. The test expanded it independently, derived the correct handle, and submitted its digest and the registered public key with an empty signature. The transaction reverted at block 11,097,494 with `BadInputSignature()`. [Unsigned receipt](https://explore.qore.network/tx/A6EAFAD61976432300917729CF2BD23B0E7D7001781ABE5BE9ED5A515AA9DA4C) |

The deployer paid 0.056782 test QOR in transaction fees for the policy commitment and settlement top-up. It transferred 0.5 test QOR to the existing coprocessor for batch gas. The three EVM cases in the table cost 0.125491950 test QOR in sender fees. [Hybrid-signed policy](https://explore.qore.network/tx/1D8F9CB414CFC5B936D27EA42890A92A612FA3CD32C1808974C70CE79737F5D5) · [Settlement funding](https://explore.qore.network/tx/CDAA2AC91AC3C679B76D6CB41C8433CA0F5294A72AF3B62D0B86C43CD44F07C8)

An earlier browser submission in batch 81 imported a valid proof and moved zero. The sender’s authorized threshold opening confirmed insufficient wrapped funds. Alice then wrapped one micro-QOR, and Bob verified the increase from the fresh payment above. [Earlier submission](https://explore.qore.network/tx/DB280DD7AEE62FC09B1A9519A4299347D7C64021697CD823DB8F9540C297A51C) · [Sender’s private read request](https://explore.qore.network/tx/F657557B781195FF200982804997ACD4E06CC2EB5E68E618E3413CBD1BC744BD) · [Wrap receipt](https://explore.qore.network/tx/4B1DEC9DA367C0B4CA10B29E6D61F56C6071E94908984C3B992E8C28E47F099E)

The native verifier checks the knowledge proof on the VPS. Diana checks the attestation with `pqcVerify`. The readback compares the archived proof’s expanded digest with the mined input event. The watchtower reproduced all six leaves in batch 83. Both rejection receipts emitted zero logs. [Transcript](docs/proof/input-verifier-diana.json) · [Browser-generated proof](docs/proof/input-verifier-diana.json.proven.bin) · [Ordinary ciphertext](docs/proof/input-verifier-diana.json.ordinary.bin) · [Verifier status](https://fhish-qorechain.vercel.app/api/fhish/status)

The rollout passed all nine Rust engine and input-proof tests, both wallet browser tests, the standalone Chromium proof test and the production suite (four Foundry tests and twelve Node tests). The in-process end-to-end suite passed. The isolated Docker run completed all 38 steps in 586.2 seconds, matched all 81 repaired operations and accepted 128 of 128 precompile checks. The committee workers used the deployed custody binary under Rosetta on the local Mac. [Production test configuration](scripts/load/production.sh) · [End-to-end assertions](packages/node/src/e2e.mjs)

**Availability on December 1.** Around 16:50 UTC the VPS stopped answering HTTPS and SSH during a separate Linux compatibility run. At 17:33 UTC, new attestations and the live gateway readback were blocked. The static proof files still matched the committed bytes, and both the Diana EVM RPC and Cosmos transaction index confirmed all three receipts. The 17:44 UTC Vercel release passed the 375 px and 1440 px receipt checks and live contract inclusion. Its final verifier health check timed out. [Archived evidence](https://fhish-qorechain.vercel.app/proof/input-verifier-diana.json)

To recheck the recorded evidence using the hosted verifier and Diana RPC, run `scripts/privacy/locked.sh node deploy/web/input-rejections.mjs docs/proof/input-verifier-diana.json`. Set `FHISH_PROOF_CHECKER` to the proof-enabled native binary to additionally verify the archived list against the public key, CRS and recorded domain on your own machine. To collect a fresh payment, use Alice and Bob with token- and oracle-scoped signing windows. Alice needs at least one wrapped micro-QOR. A successful transfer receipt can move zero if the sender’s encrypted balance is too small. The runner also checks Bob’s private balance increase. Use a new checkpoint path for each independent run. Run `scripts/privacy/locked.sh node deploy/web/live-payment.mjs .data/diana/proof-payment.json --proof-evidence`, then `scripts/privacy/locked.sh node deploy/web/input-rejections.mjs .data/diana/proof-payment.json --broadcast` to mine the two expected reverts.

The same Linux ARM64 build passed all five upstream application scenarios on a fresh proof-enabled key set, including the Chromium proof, domain checks, Fhenix vault and both ERC7984 flows. All five also passed with the legacy development fixture. During an earlier memory-capped run Chromium was killed and several Node requests encountered closed HTTP sockets. The Node SDK now retries an identical attestation once when its socket closes. A transport check confirmed that HTTP rejections propagate without a second attempt. [Compatibility tests](examples/compat/scenarios.test.mjs) · [SDK transport](packages/sdk/src/client.js)

An independently compiled Linux ARM64 Rust verifier also checked the archived proof in a network-disabled container. It accepted the payment domain, rejected the same bytes for Bob, and rejected the ordinary list. To verify the positive case offline, use Diana’s public encryption key and CRS matching the hashes in the [anchored policy](docs/proof/input-policy-diana.json).

```sh
metadata=$(node -p 'require("./docs/proof/input-verifier-diana.json").runs[0].metadata')
fhish-engine check-input-proof --public-key public_key.bin --crs crs.bin \
  --list docs/proof/input-verifier-diana.json.proven.bin --metadata "$metadata" --ty 5
```

## Sponsored refill worker · December 1, 2026

After the 18:53 UTC VPS reboot, the locked activation command confirmed the deployer’s single 5.925 test QOR grant at block 11,103,235. Its 0.024798 QOR fee brought the debit to 5.949798 QOR. At block 11,103,262 the dedicated signer sent 0.375 QOR to the preview account and 0.100 QOR to the coprocessor in one transaction, with a 0.027394 QOR fee. The read-only verifier checked both bank sends, the signer, fee cap, successful receipt and prepared account. The refill heartbeat reported 5.386192 QOR remaining. [Deployer grant](https://explore.qore.network/tx/287AED86155713CDC2585B26F15A04F2E410D191A8115B2EBACE74FF4418A972) · [First refill](https://explore.qore.network/tx/66A3988658E89707FCBC69BE4C2867EE2CDFDD0D094C04321D519BFCA0FB3085) · [Read-only check](docs/DEPLOY.md#sponsored-demo-refill-on-the-vps)

Docker reported healthy for the gateway, coprocessor, nodes 0–2, watchtower and demo sessions. Their public endpoints answered on Diana. All three node signer addresses matched the manifest. The input verifier ran inside the coprocessor and its binary SHA-256, proof scheme and public parameter pins matched the deployed policy. All eight Fhish containers had equal RAM and memory-plus-swap caps. The gateway used a 128 MiB cap, sessions and refill 192 MiB each, nodes 768 MiB each, watchtower 800 MiB and coprocessor 900 MiB. [Verifier policy](docs/proof/input-policy-diana.json) · [Gateway status](https://fhish-api.201-18-198-162.sslip.io/status)

The first signed-out attempt stopped before a lease because Traefik’s address had changed during the reboot. After refreshing the exact trusted addresses and recreating only the session service, a 1440 px Chromium context claimed the preview account and made one encrypted payment with no wallet extension. Diana mined the payment at block 11,103,359. The browser verified final Merkle inclusion in batch 85 and opened the expected remaining balance with signed replies from nodes 1 and 2. The private read was mined at block 11,103,437. The watchtower replayed all six leaves in this batch with zero differences or missing inputs. Three unclaimed accounts remained after the check. [Payment](https://explore.qore.network/tx/F5BB90927FBA63FCAEAED1750777B516D4CE6844447325D9EBEE8F7F23320E40) · [Batch](https://explore.qore.network/tx/F1CD4BB67CBA415EA390E2AA51CF209C0D20A131984626B94DA884612B0DD68D) · [Private read](https://explore.qore.network/tx/7ECD029B5F3EF90A196018E81A304D3912DA83AFB3E631E4E00C0AC567544980) · [Browser receipt](docs/proof/post-reboot-payment-diana.json)

`node --test deploy/demo/refill.test.mjs` passed all four checks on Node 24 and 26. They cover the full judging budget, authenticated wallet sealing, SQLite journal replay and daily account identity. The account test also checks missing and stale health. Compose configuration validation confirmed the signer envelope and read-only wrapping key are scoped to the refill worker. With its peers offline, the local gateway returned HTTP 503 and `refill.state=unavailable`.

## Sponsored payments without a wallet · December 1, 2026

Two signed-out Chromium 158 contexts opened the production Pay page with no wallet provider. Each tab chose a fresh amount, encrypted it, checked the Diana transfer receipt and verified its balance handle against a final settlement batch. Each opened signed replies from nodes 0, 1 and 2 and recovered the expected remaining balance. The test checked the 44 px start control, the QoreX option and horizontal overflow at both widths. [Public receipts and ciphertext digests](docs/proof/demo-sessions-diana.json) · [Run the browser check](deploy/demo/README.md#signed-out-browser-check)

| Viewport | Final batch | Payment | Sealed read |
| --- | ---: | --- | --- |
| 375 px | 79 | [Diana transaction](https://explore.qore.network/tx/6C27C9E15317AECE6CB9029C5CA93C1845562B426FAA85E66755D116DC1AD695) | [Reader request](https://explore.qore.network/tx/4F416A3E75EBE2928FA94CA40DD4BA0F35B7CA46217EB17C94BAAAE7EFB7C584) |
| 1440 px | 80 | [Diana transaction](https://explore.qore.network/tx/F2610A6EA42F885647DE37B40B7867249052C6BB077AAD9E91EFDE8E6A78FC1B) | [Reader request](https://explore.qore.network/tx/156118D5C62F2550451FC43CA624A004D59FE9DEED2C4FC4C52740CBAB1E9CF2) |

The live limiter rejected a fourth request from the same IP within an hour with HTTP 429. The available pool remained unchanged. The deployer spent 2.983507 test QOR on the launch pool and settlement, including both bank fees. An earlier mobile check exposed a credential collision before submission. The recorded payments used the fix. The two runs used the input policy deployed at the time, recorded in the evidence. [Funding, pool registration and rate-limit evidence](docs/proof/demo-sessions-diana.json)

## December 1 judge rerun on the deployed Diana key set

After the worker rollout, Chrome sent two fresh encrypted payments on the public Pay form. The 375 px payment finalized in batch 72 and the 1440 px payment in batch 73. For each, Bob verified three signed replies, a one-micro-QOR balance increase and final Merkle inclusion. The public watchtower matched all 18 leaves in batch 72 and all six in batch 73. [Mobile receipt](https://explore.qore.network/tx/2C1841D79197833BB292C7DD9755FFD3740CCA84CF772294B0354E8B5280F295) · [Desktop receipt](https://explore.qore.network/tx/C3D9904603CC53E00DD1B47A487776081CCC9FBD809B98DC6AB585800FC648B4) · [Payment, readback and replay evidence](docs/proof/hosted-payments-worker-update.json)

The first batch waited for settlement because the coprocessor had 0.355 test QOR and Diana required 0.426 upfront. A 1 test-QOR transfer from the project deployer funded the outstanding batch. The original payment settled without resubmission. The earlier custody rollout also has two final hosted payments in batches 63 and 64. [Coprocessor fee funding](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/7F5E8F25F084E43184458211A439C95AB478113D26FE9E3B13105787F18E5296) · [Earlier payment receipts](docs/proof/hosted-payments-operator-users.json) · [Live replay status](https://fhish-api.201-18-198-162.sslip.io/watchtower/status)

The release checks below used a clean copy of `dd28bfb`, the completed Diana release, with the hosted replay and privacy-reader changes under test. The legacy compatibility rerun exercised all five upstream application scenarios. Two additional checks reproduced Diana batch 67’s RDK messages and verified the coprocessor’s hybrid signing window through the official MCP client. [Compatibility results](#compat) · [QoreChain kit evidence](docs/proof/rdk-diana.json)

| Rerun | Observed result |
| --- | --- |
| Contract, Rust and workspace suites | 46 ordinary Foundry tests passed. The production run exercised the FFI cases skipped by the ordinary command. Seven Rust engine tests, three node tests, four devchain tests including live Diana signature rejection, and one MCP test passed. A fresh local key set passed all 72 threshold self-checks. |
| Production and application examples | Four production Foundry tests and 12 Node tests passed, including restart recovery, gas limits and full application scenarios. All 11 example contracts passed their Foundry checks and all 11 example applications ran. |
| In-process end to end | The 248.4-second run evaluated 614 operations, processed 204 transactions and accepted all 125 signature checks. The committee ruled fraud on the deliberately wrong result. After repair, the watchtower matched all 81 operations in the replay. [Run counters](docs/proof/judge-in-process-rerun.json) |
| Cosmos and cross-VM | Two native payment tests, three EVM parity tests, two native payout tests and two EVM gate tests passed. The wasmvm meter measured 2,871,667,662 internal gas for the valid three-result batch and 2,854,653,154 for a rejected signature. The native receipt for Diana request 84 was read back. The official private QoreChain validator processed 13 transactions and released 1 QOR against two committee votes, leaving 4 QOR in reserve. [Private validator receipts](docs/proof/judge-validator-rerun.json) |
| Release packages and public UI | A clean external npm consumer installed the three packed archives, exercised all three scaffolder cases, encrypted 21 and opened 42 from three signed node replies on the local devchain. Diana request 37 records the [earlier public consumer run](docs/proof/consumer-install.json). The consumer also passed strict TypeScript checking and Hardhat compiled five Solidity files. The dashboard built. The public receipt, docs and Merkle-inclusion checks passed at 375 and 1440 px. |
| Privacy and custody | The ceremony verified dealer exit and all three authenticated bundle loads. The scanner controls and recorded Diana payment and committee anchors passed. The local audit completed 13 scenarios and returned **FAIL** for machine custody and delivery tracking. One host held a quorum and 26 private reads lacked an on-chain delivery confirmation. |

The hosted Diana privacy reader reconciled 198 transactions, replayed 28 application methods and verified all three node pairs on the archived recipient’s request. Its verdict remains **FAIL**. The audit found 37 historical operator journal entries containing authorized openings and 30 of 33 private requests without an on-chain delivery confirmation. Its Mac filesystem inspection could not establish current host custody. The separate VPS inspection establishes that one team still administers a quorum. Only one always-on committee host was provisioned. A second host is needed for a physical split, and three hosts are needed to keep each host below quorum. Colima timed out on the Mac. The same isolated evaluator probe passed against the cached VPS worker image with networking disabled and a read-only filesystem. It produced the addition digest and refused both partial and direct decryption. [Rerun measurements and limitations](docs/proof/privacy-rerun-operator-users.json) · [Privacy audit](docs/PRIVACY.md)

The external consumer used the packed release archives. Public npm publication waits for Nick. The private validator accepted the native Wasm upload. On public Diana, proposal 62 closed at 13:30 UTC on December 1 with zero voting weight and status `PROPOSAL_STATUS_REJECTED`. The upload still requires governance approval. [Final proposal and tally](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62)

[Measured latency, sizes and mined batch gas](docs/PERFORMANCE.md) · [Hosted custody evidence](docs/proof/operator-users-diana.json) · [Dealer transcript on Diana](docs/proof/dealer-anchor-diana.json) · [Packed release checks](#packed-consumer-and-cross-vm-release-checks)

### Committee memory and batch repair

The first VPS container drill exhausted a 320 MiB test-node limit while the committee compared an incorrect encrypted addition. The two recovering nodes peaked at 552 and 566 MiB. The live committee now has 768 MiB per node with swap disabled. A failure to distinguish two observations of chain state also allowed the old digest to be posted immediately after a rewind. The repaired coprocessor reads the invalidation events, next sequence and batch count at the same block and waits for the old range to be marked invalid. The faulty run matched 80 of 81 leaves after repair. The fixed run matched all 81. The service recovery and watchtower regression tests passed. [Before and after replay](docs/proof/settlement-repair-rerun.json) · [Memory measurements and live limits](docs/proof/committee-memory-diana.json)

The subsequent Docker run completed all 38 steps in 926 seconds. Linux workers evaluated 616 operations in 35 batches and the devchain accepted 134 of 134 signature checks. The committee ruled fraud on the deliberately incorrect addition and the repaired range replayed 81 of 81. The Mac challenged a cross-build byte difference, the committee ruled no fraud and the challenger lost its bond. After the genuine challenge, the three committee containers used 81–86 MiB each, down from peaks of 489–590 MiB, with zero restarts. [Docker rerun and measured memory](docs/proof/judge-docker-rerun.json)

The tested settlement and committee changes went live on Diana at 13:37 UTC. The coprocessor and all three decryption containers passed their health checks and served the verified source hashes. Each decryption process kept its distinct UID, private share directory and read-only mount. The hosted watchtower kept following Diana throughout the worker rollout. [Deployment and custody readback](docs/proof/worker-rollout-diana.json)

The local dashboard production build succeeded on retry after an earlier build received SIGTERM. Chromium then exercised the unchanged walkthrough against the Mac devchain and live local workers. Landing, Pay, Mandate, Score, Verify, Overview, Docs and Secret Tally passed at 375 and 1440 px. The walkthrough sent a payment, opened the balance, verified committee signatures and checked Merkle inclusion. [Browser assertions](packages/dashboard/scripts/capture.mjs)

The additional Chromium proof test passed using actual TFHE WASM. The two QoreX integration tests passed using QoreChain’s wallet test fixture. The hosted payments above used a funded signer on public Diana. [Proof assertions](examples/compat/sdk-proof.test.mjs) · [Wallet integration assertions](packages/dashboard/test/qorex.spec.mjs)

## Earlier release evidence

No test mocks a chain, a key or a cipher:
- Contract tests verify real ML-DSA-87 signatures. The forge EVM has no QoreChain precompile, so a harness at
  `0x…0a01` calls the official `@qorechain/pqc` over FFI; it never returns a canned answer.
- Engine tests use real tfhe-rs keys.
- Every service test runs real processes.

### Original December 1 baseline (IST)

All 49 local tests passed. Diana accepted the valid signature and rejected the changed message. The engine selftest passed 72 threshold checks. Both e2e runs and the browser capture passed. The Docker run took 114 seconds, evaluated 83 operations, posted nine batches and recorded 33 successful precompile checks. Its pinned watchtower replayed all 81 operations in the fraud drill with zero mismatches after repair. The extra two operations belong to the cross-build challenge. [Docker evidence](docs/proof/docker-e2e.json) · [In-process evidence](docs/proof/local-e2e.json)

### Original test inventory

| Suite | Tests | Command | What it covers |
|---|---|---|---|
| Contracts (Foundry) | **35** | `cd packages/contracts && forge test` | Executor (8): typed handles, op hash chain, ACL, input attestations bound to user and app, wrong key or digest. Settlement (8): ML-DSA-87 batches, on-chain leaves and root, finality, fraud proof with invalidation, rewind and payout, rejected challenge, 2-distinct-node rule, bonds and windows. cQOR (7): wrap/transfer/unwrap paid only against a settled 2-of-3 receipt, unaffordable unwrap pays 0, forged/unsettled/replayed results refused, one node alone refused. Seal keys (3): ML-DSA binding, pqcKeyStatus match. PQC (3): fails loudly when the precompile is inactive, real accept/reject. Mandate (3) and Score (3) |
| Engine (Rust) | **7** | `cd packages/engine && cargo test --release` | Every op against the real client key, any two nodes decrypt, shares sum to the real LWE key, a guessed share gives garbage, determinism, serialization |
| Engine selftest | 72 checks | `fhish-engine keygen --out K --keep-client-key && fhish-engine selftest --keys K` | 4 rounds of random values, 6 ops, 3 node pairs |
| Node services | **3** | `cd packages/node && node --test test/*.test.mjs` | Two engine processes give identical bytes (5 ops plus select and ebool eq); WASM-encrypted inputs expand, compute and decrypt; wrong-type inputs refused |
| Devchain | **3 + 1 live** | `cd packages/devchain && node --test test/*.test.mjs` (`FHISH_LIVE=1` adds the live one) | pqcVerify accepts and rejects; pqcKeyStatus needs a proof of possession; a mined transfer. **Live:** qorechain-diana's precompile accepts the same signature and rejects a tampered one |
| MCP | **1** | `cd packages/mcp && node --test test/*.test.mjs` | A real MCP client lists the 7 read-only tools; schema-checked input |
| End to end, in process | 1 scenario | `node packages/node/src/e2e.mjs` | Below |
| End to end, Docker relayer | 1 scenario + 1 step | `FHISH_ENABLE_DRILL=1 scripts/docker-up.sh && FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs` | The same scenario against the containerised coprocessor and nodes, with the watchtower run from the same pinned image ([docs/proof/docker-e2e.json](docs/proof/docker-e2e.json), 114 s). The extra step: a watchtower on another engine build (macOS) challenges a noise-bit difference; the committee re-runs on the pinned build, rules no fraud, and the challenger loses its 0.5 QOR bond |

**49 local tests, one live signature test, two end-to-end scenarios and a browser verification run.**

## The end-to-end scenario ([docs/proof/local-e2e.json](docs/proof/local-e2e.json))

53.8 s on an M-series laptop: 81 FHE operations, 12 attested inputs, 7 ML-DSA-87 signed batches, 29 on-chain
`pqcVerify` calls (all true), 3 settled 2-of-3 decryptions, 1 fraud proof.

| Step | Checked result |
|---|---|
| Alice and Bob register QoreSeal keys bound to their ML-DSA-87 keys | registered (366k gas each) |
| Alice wraps 5 QOR, then decrypts her balance (2 nodes, sealed to her ML-KEM key) | 5,000,000 |
| Alice encrypts 1.5 QOR client-side (tfhe WASM, 16,883 bytes, 5 ms) and sends it | Alice 3,500,000 · Bob 1,500,000 |
| Alice tries to send 9 QOR she does not have | nothing moves (balances above unchanged) |
| Bob unwraps 1 QOR | paid exactly 1 QOR against a receipt signed by nodes 0 and 1 |
| Mandate: Alice funds 2 QOR and sets an encrypted 1 QOR limit; the agent pays 0.4, tries 0.8, pays 0.5 | remaining 100,000 (Alice decrypts); Bob 1,400,000; the agent's decryption request refused (`NotAllowed`) |
| Score: Alice (120, 90, 40), Bob (50, 30, 20); model 100 + 3x₁ + 2x₂ + 5x₃ ≥ 700 | Alice approved, Bob declined; only Alice decrypts her score: 840 |
| Fraud drill: the coprocessor posts a real ciphertext of a wrong value (result + 7) | watchtower: 80 of 81 ops match, challenges the one that doesn't |
| Committee re-runs; FHE eq(posted, recomputed) threshold-decrypted | fraud; batches invalidated; the watcher gains 1.9998 QOR (bond 2 + own 0.5 − gas) |
| Honest results re-posted; the watchtower re-scans | 81 of 81 match; Alice's balance 4,500,000 |

## Public Diana demo

The browser check fetches the public payment references from Vercel, reads the corresponding receipts directly from Diana, confirms the historical call accepts the signed input, switches between the two live credit decisions, opens the docs, and submits a Merkle inclusion proof to the settlement contract using a read-only call. Run `scripts/privacy/locked.sh node deploy/web/check.mjs` with the installed Chromium. [Payment demo](https://fhish-qorechain.vercel.app/payment/) · [Browser check](deploy/web/check.mjs)

On 1 December 2026 (IST), headless Chromium passed on the production deployment built from `94586b6`. At 375 and 1440 pixels, the verifier read chain heads 11,055,514 and 11,055,516 and confirmed the 1 QOR settlement with nodes 0 and 1. The landing page switched between approved and declined, Quickstart opened, and all three pages fit both widths. The mobile verifier recovered after an interrupted RPC connection. The desktop console returned `true` from `settlement.verifyResult`. The dashboard proxy and direct VPS endpoint agreed on the transfer (11,050,558), private read request (11,050,653) and settlement (11,050,668). [Gateway receipt](https://fhish-api.201-18-198-162.sslip.io/payment)

### Fresh hosted payments and custody

After the UID separation, Chrome sent two new payments through the hosted Pay form on the active token. Bob’s wallet verified three distinct ML-DSA signatures, opened each delivery, and checked a one-micro-QOR balance increase per transfer. Both final result proofs passed on Diana. The public transcript records the handles and receipts and omits the opened balances. [375 px, batch 63](https://explore.qore.network/tx/E11E37FDF0F3EE17C8B94A337650D58F2DBDD0AE62F3C4E11B6AB7C37C95E102) · [1440 px, batch 64](https://explore.qore.network/tx/6A2D88E444F1044E17530E20FE7F033DB7F331F3AAF5E871B7E99335C71C64E3) · [Fresh payment transcript](docs/proof/hosted-payments-operator-users.json)

On December 1, headless Chrome used the production Pay form and a scoped wallet to send two fresh encrypted payments on the original token. The 375 px and 1440 px transactions finalized in batches 54 and 55. Each run encrypted a new 16,883-byte compact ciphertext in the tab, matched its attestation to the mined executor event, and verified the recipient handle’s final Merkle proof on Diana. Bob’s off-page wallet opened the signed responses from nodes 0, 1 and 2 through the Vercel proxy and checked that the private balance rose by exactly one micro-QOR. The public transcript omits the opened balances. [Original-token transcript](docs/proof/hosted-payments-original.json) · [Acceptance test](deploy/web/live-payment.mjs)

On the active, supply-capped token, Alice wrapped 0.000002 test QOR and made two more fresh transfers of 0.000001 QOR. Both widths fit the viewport and showed the mined receipt. Bob again verified a one-unit increase using three signed replies for each transfer. [Initial wrap](https://explore.qore.network/tx/B838A1081122E19EEA62E3D9A6A006681F420CACD0DB567176382118EDBA661B) · [Capped-token transcript](docs/proof/hosted-payments-capped.json)

| Browser width | Payment block | Final batch | Recipient’s private read |
|---|---:|---:|---|
| 375 px | [11,079,143](https://explore.qore.network/tx/6CA458A381F9EC92B6472F172B52F2CCF8A35284CC0131DB61B1331F362B4F88) | 57 | [Request](https://explore.qore.network/tx/5493CEADBDB211F74C2EC8E5FBEE660B939E76B872059F4DE65066E3BB916977) |
| 1440 px | [11,079,235](https://explore.qore.network/tx/DA29FAE1DBE7A933295160AF309430BE7788BC018E2421C09CB78130E0F2BC03) | 58 | [Request](https://explore.qore.network/tx/E575793D747DAB5A4C4F3664EC7B4D3F890C7B58FB7A647419973D0743F4DE80) |

To repeat the payment test, use the funded project wallets, their scoped windows, Alice’s wrapped balance and Bob’s registered opening identity. Supply a fresh output path for a new run. Reusing the existing path resumes the recorded transactions.

```sh
scripts/privacy/locked.sh node deploy/web/live-payment.mjs /tmp/fhish-new-diana-run.json
```

The deployment check compared the creation input, constructor arguments, immutable values and full runtime bytecode of the new ConfidentialQOR with the compiler output for main and the sources at `68bef23`. The new token uses the existing executor and oracle. The original token and its balances remain at their previous address. [Creation receipt](https://explore.qore.network/tx/17C6D773D207A0D119347B8DBA223E410464F0192306B7D86CD4C7B89E266E16) · [Deployment record](deployments/diana.json)

The 2-vCPU amd64 VPS reported 7,945 MiB total RAM, 792 MiB free and 2,199 MiB available immediately before the first build. That attempt hit its 2 GiB container limit. Before the successful build, 1,762 MiB was free and 2,515 MiB available. The locked tfhe-rs 1.8.2 release build took 19m55s using `CARGO_BUILD_JOBS=2`. The temporary encrypted build swap and builder were removed. The engine SHA-256 was `a44661cd2a0ff101b7a46c36e0f04a030ed698c8ae800a84fb9abc3114786abb`. Provisioning verified the checkpoint and 546 ciphertext files before the four workers resumed. The deployer transferred 3 test QOR to the coprocessor for batch fees. [Fee funding](https://explore.qore.network/tx/80E1DCFE98CAFAD0C3F25731EC02A711E09EBEEAB12AB30C752387801598D6CD) · [Provisioning](deploy/README.md)

Five production engine tests passed. A fresh ceremony verified process exit, removal of the dealer directory, and three intended recipients. Each hosted node opened its own QoreSeal envelope and rejected both siblings’ envelopes. All four workers had separate mount namespaces, role-only secret mounts and disabled swap. The audit verified removal of six legacy plaintext files across the workstation’s two environments and found zero plaintext share or client-key files in the VPS deployment tree. Independent operation still fails because the same VPS operator controls the quorum. [Custody audit](docs/PRIVACY.md) · [Live worker evidence](docs/proof/custody-diana.json) · [Dealer evidence](docs/proof/custody-ceremony.json)

The [performance report](docs/PERFORMANCE.md) includes six measured operations, serialized sizes, the TFHE failure estimate and 61 mined Diana batch receipts. npm publication waits for Nick.

### Hosted watchtower replay

At 09:48 UTC on December 1 the public VPS watchtower had replayed every posted batch through Diana block 11,080,746, including the three invalidated batches. It fetched or recomputed all 864 leaves across batches 0–64. The Linux evaluator matched 413 posted digests and reported 451 byte differences across 42 older batches (IDs 1–48). Every leaf in batches 49–64 matched, including both fresh hosted payments, and zero inputs were unavailable. A differing digest is grounds for inspection. Establishing fraud requires a committee ruling on plaintext equality. Diana records that ruling for operation 103 in batch 6. [Per-batch snapshot](docs/proof/watchtower-diana.json) · [Current status and differing digests](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Confirmed fraud ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B)

Independent replays on the M4 and the hosted Linux evaluator confirmed that build differences account for at least one historical discrepancy. The three sampled leaves used the same public Diana key and the operand digests available when each batch was posted. [Both engine hashes and all nine digests](docs/proof/watchtower-build-comparison.json)

| Diana operation | Mac matched the posted bytes | VPS matched the posted bytes |
| --- | --- | --- |
| Batch 1, sequence 11, select | Yes | No |
| Batch 6, sequence 103, add, confirmed fraud | No | No |
| Batch 63, sequence 811, add, fresh hosted payment | No | Yes |

Only the committee ruling establishes the fraud verdict in batch 6. The later [two-epoch replay](docs/proof/watchtower-epochs-diana.json) covers every leaf and resolves the other 450 byte differences.

## Measured costs (devchain, same gas formula as QoreChain's precompile)

| Action | Gas |
|---|---|
| Deploy executor / settlement / oracle / token | 1.48 M / 1.62 M / 0.91 M / 0.83 M |
| Post a batch (one ML-DSA-87 check + leaves) | 360 k (2 ops) to 567 k (34 ops) |
| Settle a public decryption (2 ML-DSA-87 checks + Merkle proof) | 680–700 k |
| Encrypted transfer (attested input + 6 FHE ops) | 848 k |
| Agent payment through a Mandate | 1.15 M |
| Score application (3 attested features, 9 FHE ops, a decryption request) | 1.75 M |
| Register a seal key | 366 k |

One `pqcVerify` call costs 25,000 + 8 per input byte, as on QoreChain. The input is a 2,592-byte key plus a
4,627-byte signature, so each check is about 85 k gas plus calldata.

## Engine timings (Apple M-series, 2_2 parameters, tfhe at opt-level 2)

| | |
|---|---|
| Keygen (server key 180.6 MB) | 4.8 s |
| 6 ops on euint64 (add, sub, le, select, max, eq) | ≈ 1.7 s |
| Expand one input | 2–7 ms |
| Browser-WASM encryption of one u64 | 5 ms (16,883-byte list) |
| Coprocessor evaluation, whole e2e | 81 ops in 12.6 s |

## Browser verification and image capture

With a fresh Docker deployment, run the external e2e and start the dashboard preview as described in the [README](README.md#run-it). In another terminal run the capture command. Playwright needs Chromium. If an existing Chromium binary is available, set `FHISH_CHROMIUM` to its executable path.

```bash
pnpm --filter @fhish/dashboard exec playwright install chromium --only-shell
pnpm --filter @fhish/dashboard capture
```

The capture makes a real local payment and submits a scoring application. Start with a fresh completed Docker scenario for each capture. It checks each of these outcomes before saving the corresponding screen.

| View | Browser check |
|---|---|
| Landing | Read an actual batch root and render its fingerprint. |
| Pay | Alice sends 0.5 QOR. The tab verifies the signatures on two ML-KEM-1024 envelopes and combines the balance to 4.5 QOR. |
| Mandate | The Built on Fhish card links to the Hando desk and repository. The contract suite covers the underlying spending and read permissions. |
| Score | A new application with encrypted features 120, 90 and 40 settles. The applicant opens 840 points and the lender sees approved. |
| Verify | Select a real result, verify its Merkle inclusion on chain, find the successful fraud ruling and open an oracle receipt. |
| Overview | Read operations, batches and committee status. |

A separate browser pass also exercised wrapping, a settled 0.25 QOR withdrawal, switching accounts, and funding a 1 QOR mandate whose owner decrypted 0.6 QOR after a 0.4 payment. With the stack stopped, Pay showed setup instructions and the landing cleared its batch fingerprint.

The script checks for horizontal page overflow at 375 and 1440 px and fails on uncaught browser exceptions. The 1440 × 810 featured image is an unmodified viewport capture. [Screenshots](docs/shots) · [Browser verification script](packages/dashboard/scripts/capture.mjs)

## What is not tested here

- The screenshots exercise local chain 98000. The separate Diana run records native funding and ML-DSA registrations. Live receipts also confirm the executor and Secret Tally deployments. [Diana evidence](docs/proof/diana-e2e.json)
- The EVM window flow itself. The devchain has no native lane; the window commands are in docs/DEPLOY.md.

## Production suite

Run `scripts/load/production.sh all` from this checkout. The wrapper takes the shared heavy lock. It uses the installed node modules, offline Solidity compiler, compiled engine, and existing local key ceremony. The engine fixture needs the local public and server keys and the three node-specific share files under `.data/local/keys`. Service tests deploy an ephemeral loopback devchain and create private scratch stores on the project volume. Each service crash targets its own process group. The shared deployment manifest and any running developer network are independent of this run.

| Command argument | Assertion |
| --- | --- |
| `foundry` | A stateful handler wraps, transfers encrypted inputs, and unwraps. Its model checks both threshold-opened balances, backing, holder grants, receipt count and bond balance. Each batch uses evaluated ciphertext digests, real ML-DSA-87 signatures, Merkle inclusion, and finality at the exact window boundary. Fuzz cases check account and chain binding. Ordinary Forge runs report these tests as skipped when the FFI evaluator is absent. |
| `engine` | Encrypt zero, one and uint64 max. Check wrapping arithmetic, ordering, selection and maximum with every node pair. Check every intermediate in a 50-operation chain, each single node's missing share, redundant partials and independent-process serialization. |
| `services` | Submit a burst from two accounts, interrupt evaluation, then interrupt the restarted relayer after mining and before receipt delivery. Compare all sequence numbers, result handles and Merkle roots to the chain. A stopped KMS node leaves a working pair. On recovery that node participates in opening the same request. Both owners open their balances. |
| `gas` | Start with one leaf and 201 leaves. Use mined receipts to adjust the next batch size, including when the relayer splits an oversized range. Check contiguous coverage and Merkle roots for every leaf. Require one successful receipt to consume at least 90% of the block gas limit. Repeated real TFHE boolean constants isolate settlement gas from private arithmetic throughput. |
| `watchtower` | Use the existing fault drill on an encrypted maximum. Verify the committee ruling, invalidation, exact net bond payment, and the watchtower's clean rescan after replacement. Verify signature binding through the devchain precompile. |
| `apps` | Exercise token, auction, payroll, swap, lending, voting, airdrop, mandate and score, plus the native converter. Cases include supply capacity, premature close, empty payroll, insufficient allowance, excessive debt, duplicate ballots and claims, payment caps and the salary-band boundary. |

### Measured locally on December 1, 2026 (IST)

On an Apple M4 running Darwin arm64, `scripts/load/production.sh all` passed all **16 tests** with zero failures and zero skips. Foundry reported 148.14 s for 4 tests. Node reported 265.895 s for 12 tests. These are runner timings, excluding the shared-lock wait. The run used Node 26.5.0, Forge 1.7.1, solc 0.8.28 and the installed tfhe-rs 1.8.2 engine.

| Run | Result |
| --- | --- |
| Foundry | The invariant executed 128 actions across 16 runs, with 41 wraps, 44 encrypted transfers, 43 withdrawals and zero reverts or discards. Each of two fuzz tests passed 32 cases. The aggregate-capacity regression also passed. |
| TFHE and threshold engine | Five tests passed. All three node pairs opened each of 16 boundary results (48 comparisons). All 50 intermediates in a dependent addition chain agreed with uint64 arithmetic in 17.306 s. Each single node and single additive share fell short of the threshold. The production merge rejected all six inconsistent replicated partials. Independent evaluator processes reproduced the same serialized maximum. |
| Portable vector | A separate CLI process on the same host reproduced all nine serialized-ciphertext digests in the public vector. Creation and verification together took 5.608 s. |
| Concurrent payments and recovery | Two accounts submitted 36 transfers and produced 216 FHE operations. First submission to recovered final proof took 45.556 s (4.74 ops/s), including two relayer interruptions. Admission p50/p95/max was 61/68/69 ms. Submission to the recovered proof p50/p95/max was 44.987/45.556/45.556 s. After a KMS node restart, the owners opened balances of 119 and 81 against 200 units of backing. The devchain recorded 42 successful ML-DSA precompile checks. The test took 49.256 s. |
| Near-limit settlement | In 63.882 s the test verified every sequence and Merkle root for 11,630 leaves. One 3,809-leaf receipt used 29,516,224 of 30,000,000 gas (98.38%). A 4,354-leaf submission settled in two contiguous batches of 2,177. The 3,265-leaf calibration used 24,765,313 gas. |
| Watchtower and committee | In 8.235 s the watcher challenged operation 3, the committee invalidated the batch and the watcher received the 2 QOR coprocessor bond less transaction gas. All three operations matched on the repaired deployment. |
| Applications | The nine requested use cases and the native converter passed in 113.990 s, with 525 FHE operations and 95 successful ML-DSA precompile verifications. The losing bidder recovered their entire deposit after an excessive bid. An underfunded maximum-value payroll entry opened to zero. |
| Devchain RPC | Concurrent estimate/payment accounting passed in 201 ms. The gas-budget regression passed in 191 ms. Before the fix, the devchain estimated 41,111 gas for a request capped at its mined cost of 26,332. It now accepts that cap and rejects a cap one gas lower. |

An additional 0.952 s devchain run passed both production RPC regressions and three existing local tests. The optional Diana precompile probe was skipped in that separate run.

### Verification boundaries

- The devchain exercises its real ML-DSA precompile implementation and application operator expiry. Native QoreChain EVM-window expiry requires the native ante handler. A successful scoped-window registration on Diana does not establish expiry rejection.
- Replicated shares carry independent smudging noise. Checking two distinct nodes compares their common share. With three replies, every share has a second observation. The regression checks the production merge function with partials generated by real node engines for two different ciphertexts. A separately operated dishonest KMS process was not exercised. Correctness for a share seen only once remains unverified.
- For a second host, create a public vector with `scripts/load/production.sh vector-create /path/to/vector.json`. On a separately provisioned evaluator with the matching TFHE server key, run `scripts/load/production.sh vector-check /path/to/vector.json`. The file contains two fresh public test ciphertext lists and nine expected digests. The comparison requires byte-identical serialized outputs on both hosts. The recorded Docker/macOS drill found different ciphertext bytes for equal plaintext across those builds. No independent second physical machine participated in this suite. [Cross-build evidence](docs/proof/docker-e2e.json)

## Privacy audit

Validate the recorded evidence and scanner controls from the repository root.

```bash
node scripts/privacy/check.mjs
node scripts/privacy/attach.mjs --verify
```

The second command verifies the recorded Diana evidence with read-only RPC calls. To reproduce the reports, install the workspace dependencies, compile the contracts and supply solc 0.8.28 and the Fhish engine. The Diana reader also needs the archived operator ciphertexts, public evaluation material and the authorized recipient’s local opening credential. The hosted mode below obtains fresh attestations and committee deliveries from the running services. It can inspect their HTTP traffic. Their filesystem and console output are outside this inspection. The original loopback mode additionally needs the original service credentials. The Docker evaluator probe uses the prebuilt `fhish-relayer:local` image, a public evaluation key and one ciphertext. For a Docker daemon on a different machine, select its context and set `FHISH_PRIVACY_EVALUATOR_IMAGE` to its cached worker tag.

```bash
scripts/privacy/locked.sh node --import ./scripts/privacy/observe.mjs scripts/privacy/devchain.mjs
FHISH_PRIVACY_HOSTED_GATEWAY=https://fhish-api.201-18-198-162.sslip.io \
  scripts/privacy/locked.sh node scripts/privacy/diana.mjs
```

With the original Diana gateway and KMS services online, the following commands capture an authorized committee read and **send one testnet self-transfer and one private-read request** from the funded Bob account. The checkpoint records its transaction hash so a retry can resume. The attachment step verifies the request bitmap, the transfer, the storage word, the finalized Merkle proofs and the ML-DSA signatures against the live chain.

```bash
mkdir -p scripts/privacy/.work
node scripts/privacy/current-service.mjs scripts/privacy/.work/current.json
node scripts/privacy/live-payment.mjs scripts/privacy/.work/payment.json
node scripts/privacy/open-payment.mjs scripts/privacy/.work/payment.json scripts/privacy/.work/output.json
node scripts/privacy/attach.mjs scripts/privacy/.work/current.json scripts/privacy/.work/payment.json scripts/privacy/.work/output.json
node scripts/privacy/check.mjs
```

The default operator endpoints are loopback ports 8820 through 8823. Set `FHISH_PRIVACY_DIANA_RELAYER` and the comma-separated `FHISH_PRIVACY_DIANA_NODES` when using another operator endpoint. The checker verifies evidence integrity, including adverse findings. [Privacy audit](docs/PRIVACY.md) · [Devchain evidence](docs/proof/privacy-audit-devchain.json) · [Diana evidence](docs/proof/privacy-audit-diana.json)

## Packed consumer and cross-VM release checks

The three 0.1.0 archives contain 58 files. A clean npm install outside the checkout resolved all three packages. Every installed Fhish file matched its tarball and the copies used for deployment. The typed consumer compiled with TypeScript 7.0.2. Three starter checks covered a new directory, an existing empty directory and preservation of an occupied directory.

| Check | Observed result |
| --- | --- |
| Contract import | Foundry and Hardhat 2.23.0 each compiled the five Solidity files for the generated Double contract with solc 0.8.28. |
| Browser starter | Vite 7.1.12 produced the browser and WASM bundles. Chromium 158 checked the setup-required state at 375 px and 1440 px. A second run generated a QoreSeal recipient key in the page, encrypted 21, verified its attestation, submitted compute and decrypt through an EIP-1193 wallet adapter, and unsealed 42 from three signed replies in the browser. |
| Devchain 98000 | The browser encrypted 21. The deployed consumer computed an encrypted double, verified final Merkle inclusion, and opened 42 with three authenticated QoreSeal envelopes for request 1. |
| Diana 9800 | The npm consumer encrypted 21 with Node TFHE WASM and opened 42 with three authenticated envelopes for request 37. The transcript includes the successful deployment, compute, batch and decryption-request receipts. |
| Standalone examples | `scripts/examples-all.sh` passed all 11 Foundry tests and all 11 encrypted application scripts on a fresh devchain. The scripts confirmed 71 successful application deployments and writes. The transcript records the individual transaction hashes and checked values. |
| Diana applications | Three standalone scripts passed. Credit score opened 23 and approved the applicant. Salary band accepted 60 and rejected 39. Encrypted voting published one yes vote. All four final-archive verdicts were rechecked against the deployed oracle (request IDs 13–16). |
| Native payout | Two Rust integration tests passed, covering exact funding, bank balance rollback, caller authorization and one-time recipient payment. wasmvm 2.3.5 accepted the checked 167,306-byte Wasm module. |
| EVM approval gate | Two Foundry tests passed. On Diana the gate crossed 0x0901 and wrote Native receipt 84 at EVM block 11,054,883. The gate’s runtime and oracle receipt hashes are recorded. |

The Diana writes used the public EVM RPC with the existing matching coprocessor and three committee nodes running on loopback. The outside consumer supplied the service endpoints explicitly.

The release regression run passed **46 Foundry contract tests**, **7 Rust engine tests**, **3 Node service tests**, **4 devchain tests** (including the live Diana signature probe) and **1 MCP test**. The production runner separately passed **4 Foundry tests** and **12 Node tests**. Both production counts exclude the baseline suites. All of these runs reported zero failures.

The custom payout on Diana is **BLOCKED pending governance**. A live simulation returned the allowlist refusal for the predicted address. The prepared five-message proposal stores the verified Wasm, instantiates without an admin and pins that target. The deployed gate’s receipt-book call is independently queryable on Diana. [Consumer transcript](docs/proof/consumer-install.json) · [Cross-VM receipts](cross-vm/diana.json) · [Governance proposal](cross-vm/proposal.json)

## Compat

On December 1, 2026, solc 0.8.28 compiled the upstream Zama counter and token, Fhenix token harness and vault, and OpenZeppelin token and ERC20 wrapper from pinned sources. The legacy devchain ran all five scenarios in 49.6 seconds including compilation and setup. The run used the original development key epoch, actual TFHE evaluation, ML-DSA signatures and threshold decryption. The wrapper paid out exactly six underlying units after verifying the public receipt. [Scenario assertions](examples/compat/scenarios.test.mjs) · [Source revisions](docs/COMPAT.md#source-revisions)

The fresh proof-enabled devchain passed the same five scenarios in 122.65 seconds, including setup and compilation (six test results counting the parent). Chromium proved 7 for the Zama counter. The Rust verifier accepted the proof, the gateway signed its expanded ciphertext digest with ML-DSA-87, the contract checked the signature through `pqcVerify`, and the recipient opened 7. The gateway rejected the same list for another account, contract and type, plus an ordinary unproven list. The EVM rejected the attestation for another account or contract and rejected the handle with empty proof bytes. Fresh key generation also passed 72 threshold checks and the isolated three-node dealer custody check. An initial attempt encountered Chromium's Linux socket-path limit and a closed HTTP connection in the Fhenix scenario. Both subsequent runs used a short guest temporary directory. A second fresh key epoch passed all five scenarios in 115.03 seconds. Neither passing run reported an HTTP transport error. [Scenario assertions](examples/compat/scenarios.test.mjs) · [Gateway](packages/node/src/coprocessor.mjs) · [Executor](packages/contracts/src/FhishExecutor.sol)

Chromium generated a fresh proven uint64 list. TFHE's published Node WASM verifier accepted it and decrypted 7. Verification rejected changes to the account, consuming contract, executor, chain and type. The decoder rejected an ordinary ciphertext list, and the SDK rejected a mismatched CRS pin. The standalone test passed in 42.0 seconds. Run `scripts/privacy/locked.sh node --test examples/compat/sdk-proof.test.mjs`. [Browser and verifier assertions](examples/compat/sdk-proof.test.mjs)

The proof-enabled Linux ARM64 release passed all eight native Rust tests. Seven threshold, arithmetic and serialization tests finished in 20.58 seconds. The native verifier accepted and decrypted a proven Boolean, then rejected a changed domain, a wrong encrypted type, an ordinary compact list and a two-value proven list in 6.79 seconds. The build used the locked TFHE-rs 1.8.2 dependency with optimization level 1 for that crate. [Native proof test](packages/engine/tests/proven_input.rs) · [Engine tests](packages/engine/tests/engine.rs)

The original epoch also passed the 72-check engine self-test, the full end-to-end application run, all four production Foundry checks and all 12 production Node tests. All 11 packaged example applications passed, as did the dashboard walkthrough at 375 and 1440 pixels. [Production suite](scripts/load/production.sh) · [Packaged example runner](scripts/examples-all.sh)

The workspace run at commit `78e0c06` passed 46 Foundry tests, four devchain tests including the Diana precompile, four Node tests and two MCP tests. The two default-profile Foundry skips run in the separate production profile above. The Cosmos Rust suites passed both tests, the cross-VM native contract and EVM gate each passed both of their tests, and all three Cosmos payment checks passed using the original epoch for the byte-identical cross-engine fixture. [Cosmos payment test](cosmos/scripts/payment.test.mjs) · [Cross-VM native tests](cross-vm/native/tests)

The reference check resolved all 40 distinct pinned GitHub file links in the comparison and notices against the 19 shallow checkouts. The privacy scanner, archived Diana committee and payment checks, and the seven-tool MCP discovery test also passed on December 1.

Fetch the three upstream source dependencies with `examples/compat/fetch-references.sh` and install the locked compiler dependencies with `npm ci --ignore-scripts --prefix examples/compat`. Set `FHISH_REFS` to the external directory containing the pinned shallow clones if it differs from the default. For the original development epoch run `scripts/privacy/locked.sh env FHISH_COMPAT_LEGACY=1 node --test examples/compat/scenarios.test.mjs`. For the fresh epoch set `FHISH_ENGINE` to the proof-enabled release binary and omit `FHISH_COMPAT_LEGACY`. The latter suite creates and cleans up its own key directory and checks browser-generated proofs at the HTTP and EVM boundaries.

Diana included the compatibility runtime at block 11,080,690 (801,485 gas) and ERC7984MintableBurnable at block 11,080,694 (1,744,779 gas). The recorded creation inputs, sender, native receipt codes and runtime bytes matched for both contracts. The public `--verify` run reproduced both manifest records with solc 0.8.28 after pinning its temporary-file dependency. The compatibility compiler package also passed `npm audit` with zero advisories. [Runtime receipt](https://explore.qore.network/tx/A5E66C727A01F2A64C48996C4221337F0DDAA37AAC0D8ED5A70CE6D4C899FD71) · [Token receipt](https://explore.qore.network/tx/944FC2148DB3E333CCE8C4CC7215D1989F2DF2C00B816137B5A70ADEECD6BD5C)

On Diana, the live token minted encrypted units, transferred an encrypted amount at block 11,080,809 and settled the recipient handle in batch 66. The recipient privately opened authenticated replies from nodes 0, 1 and 2 and checked the amount. The public transcript contains the receipts and handle. [Mint](https://explore.qore.network/tx/C5C87E476C023954C9487B6E2499AD8141D5F602FF1BEE4F7EA0B319C2C1E982) · [Transfer](https://explore.qore.network/tx/082B717ACDC2DEF196B2657E036F9819A56113C2EB73A8F41F750B0395E60357) · [Private read request](https://explore.qore.network/tx/3717F660C2120C842CF03B26E12FA4D0F2675BAC6A02B38DF9A2A1A13699ABD1)

## QoreX, RDK and QoreChain kit checks

Run the wallet acceptance test after generating the dashboard ABIs, building the Fhish engine and running the local key setup. `pnpm --filter @fhish/dashboard test:qorex` starts an isolated Fhish chain with EVM ID 9800, deploys the contracts, starts the real coprocessor and opens Pay in Playwright. The test uses the official QoreX Synpress fixture and wallet mock, rejects one connection, approves a wrap and an encrypted transfer, and checks the mined event against the wallet account and recipient. It also exercises disconnect on network change and checks the 375 and 1440 px layouts. Mock 0.1.0 implements EVM transaction signing in its `planned` profile. The real QoreX extension and app now support that method. Synpress 0.1.0 has no real-extension driver. [Wallet test](packages/dashboard/test/qorex.spec.mjs) · [QoreX capabilities](https://docs.qorechain.io/qorex/dapp-integration)

Both Playwright cases passed on December 1. The wallet case followed the recipient handle into the mined coprocessor batch, checked its ciphertext digest and read the RDK data commitment. The second case confirmed that a different injected wallet cannot approve a QoreX connection. The Diana production build generated both the app and the docs.

On Diana, the Fhish SDK's official EVM preset sent a fresh encrypted payment. The public checker re-read the coprocessor's signed calldata and reproduced the six-leaf root of final batch 67. The RDK regression test encodes and decodes both native messages. The official MCP check verifies the listed coprocessor's scoped-window signature.

```sh
node packages/node/src/rdk-diana.mjs 67 0
node --test packages/node/test/rdk-batch.test.mjs
FHISH_LIVE=1 pnpm --filter @fhish/mcp test
```

**BLOCKED — native RDK publication** needs the 10,000 test QOR `x/rdk` creation stake plus fees. An anchorable layer needs an additional 1,000 QOR in `x/multilayer`. The local full node accepted the post and signed anchor at height 8. [Native replay receipt](docs/proof/rdk-67-local-replay.json). A signed two-message simulation reached the missing-rollup check on Diana. **BLOCKED — QCAI Stages 1 and 2** require Nick's Dashboard sign-in and the Ethereum (EVM/Solidity) setting. [Measured batch and simulation](docs/proof/rdk-diana.json) · [Audit call and test inventory](docs/AUDIT.md)
