# Testing Fhish

The December 2 checks use three kinds of evidence. Fast suites exercise the implementation with disposable fixtures. Public RPC and REST calls verify mined transactions and finality. Browser transcripts show what the authorized recipient actually opened. Each historical result below names its own run. [Test output](docs/proof/screening-tests.txt) · [Diana readback](docs/proof/screening-diana.json) · [Claims audit](docs/CLAIMS-AUDIT.md)

## Fast checks

Run from a checkout with workspace dependencies and Foundry installed. The Node checks use the live Diana endpoint for the precompile and the official MCP window-signature test. The default Foundry profile skips two cases that require the production FFI fixture. [Earlier submission log](docs/proof/claims-tests.txt) · [December 2 UTC transcript](docs/proof/screening-tests.txt)

```sh
forge test --offline --root packages/contracts -j 2
FHISH_LIVE=1 node --test --test-concurrency=1 \
  deploy/demo/refill.test.mjs deploy/demo/pay-sessions.test.mjs \
  packages/devchain/test/devchain.test.mjs packages/node/test/production/rpc.test.mjs \
  packages/node/test/rdk-batch.test.mjs packages/node/test/proof-log.test.mjs \
  packages/mcp/test/diana.test.mjs packages/mcp/test/mcp.test.mjs
cargo test --release --locked --manifest-path packages/engine/Cargo.toml
node --test --test-concurrency=1 packages/node/test/engine-determinism.test.mjs packages/node/test/wasm-encrypt.test.mjs
cargo test --locked --manifest-path cosmos/Cargo.toml
cargo test --locked --manifest-path cross-vm/native/Cargo.toml
FHISH_LIVE=1 node --test packages/node/test/watchtower-native.test.mjs
```

| Suite | December 2 UTC result | What was checked |
| --- | --- | --- |
| Foundry default | 46 passed, 2 skipped | Typed handles, read grants, signature verification, settlement, disputes, withdrawals and application permissions. [Tests](packages/contracts/test/) |
| Node, live probes enabled | 18 passed | Pay quotas, refill reservation and recovery, devchain PQC and RPC, RDK encoding, signed proof-log behavior and both MCP servers. [Test names](docs/proof/screening-tests.txt) |
| Rust TFHE engine | 9 passed | Arithmetic, replicated shares, serialization, recomputation and proof-domain verification. [Engine tests](packages/engine/tests/) |
| Node engine integration | 3 passed | Reproducibility in two evaluator processes, browser-compatible WASM input, and encrypted type checks. [Node tests](packages/node/test/) |
| Browser wallet and compatibility SDK | 2 QoreX tests and 1 SDK proof test passed | The official wallet mock signed local calls. The compatibility test checked a Chromium proof against its bound wallet, app, executor, chain and type. [Wallet suite](packages/dashboard/test/qorex.spec.mjs) · [SDK proof test](examples/compat/sdk-proof.test.mjs) |
| Native calldata and standalone example contracts | 3 watchtower tests and 11 Foundry example tests passed | Rechecked batch 173 on Diana, then compiled and tested each standalone application in a disposable copy with the release Solidity package. [Native replay tests](packages/node/test/watchtower-native.test.mjs) · [Example projects](examples/README.md) |
| Cosmos and cross-VM | 2 Cosmos Rust, 2 native payout Rust, 2 EVM gate Foundry, 3 Node parity checks passed | The parity count includes two subtests and their parent. The native payment uses cw-multi-test and the EVM payment uses the local EthereumJS VM. [Payment test](cosmos/scripts/payment.test.mjs) · [Gate checks](cross-vm/README.md) |

For the gate tests, install the release Solidity package in `cross-vm/evm` or copy the project into an external consumer with that package installed, then run `forge test` there. For the parity test, build the Cosmos `multitest` example first, set `CARGO_TARGET_DIR` to that build directory, and use the matching local key fixture and engine. [Release install](docs/proof/release-install.txt) · [Parity setup and recorded fixture](docs/cosmos/TESTING.md)

## Diana payment and receipt checks

```sh
node scripts/verify-screening.mjs
node docs/film/tools/verify-payment.mjs
node docs/film/tools/read-ruling.mjs
node scripts/verify-ceremony.mjs
node packages/node/src/rdk-diana.mjs 67 0
```

| Recorded action | How to read the evidence |
| --- | --- |
| Transaction and signature | Batch 67 committed six leaves at block 11,082,132. The verifier rebuilds the root and submits its digest, 2,592-byte key and 4,627-byte signature to Diana’s precompile. The film utility separately checks the input attestation on an earlier transfer. [Batch and signature readback](docs/proof/screening-diana.json) · [RDK payload](docs/proof/rdk-diana.json) |
| Pay amount | A signed-out browser sent 0.006241 wrapped test QOR at block 11,138,365. The decoder checks the method, target and zero native value, and searches all calldata, log data and topics for the published demo input. [Browser trace](docs/proof/signing-stage-pay-diana.json) · [Public scan](docs/proof/screening-diana.json) |
| Gateway epochs | Payments in batches 72, 73, 79 and 80 preceded the ZK policy anchor. Batch 83 used the proof-enabled gateway. The batch 85 browser used nodes 1 and 2. The screening readback rechecks all six public result proofs, plus batches 88 and 114. [Earlier six runs](docs/proof/claims-diana-readback.json) · [Eight final leaves](docs/proof/screening-diana.json) |
| Settlement recovery | A 2 test QOR funding transfer preceded the inclusion of sequences 1044–1053 in batch 87. The subsequent browser payment verified batch 88 and opened with nodes 0, 1 and 2. [Funding](https://explore.qore.network/tx/0287172B207B2AE3B55799F59B727E693211ADCF1641660F3D010AE5FAB2E34D?network=testnet) · [Batch 87](https://fhish-api.201-18-198-162.sslip.io/batch/87) · [Browser run](docs/proof/settlement-recovery-payment-diana.json) |
| Pay timing and refill | The batch 89 click-to-opening time was 126.987 s. The December 2 refill browser run paid at block 11,134,662 and opened its batch 114 result. Through December 15 the worker targets three ready accounts, up to 12 new grants per UTC day, up to 0.315 QOR each, with a 0.040 QOR fee allowance and 2 QOR reserve. Pay leases have a separate limit of three per IP per rolling hour and twelve globally per UTC day. [Timeline](deploy/demo/proof/latency-diana.json) · [Refill payment](docs/proof/pay-refill-dec2-diana.json) · [Budget](deploy/demo/budget.mjs) · [Health](https://fhish-demo.201-18-198-162.sslip.io/health) |
| Committee custody | The active transcript and a disposable rehearsal each match a SHA-256 memo mined on Diana, at heights 11,079,968 and 11,105,359 respectively. The reports describe team-operated custody. [Verification](docs/proof/ceremony-verification-diana.json) · [Operator record](docs/proof/operator-users-diana.json) |

## Live browser input proofs on Diana

The hosted verifier checks tfhe-rs compact-PKE proofs against a wallet-, app-, chain-, type- and executor-bound domain. The executor verifies the gateway’s ML-DSA attestation. The observed positive payment used an 18,810-byte proven list. On December 2 the local Rust verifier accepted those archived bytes with the pinned Diana public key, CRS and original domain. Two negative cases reverted at the EVM level even though their native transaction wrappers succeeded. The policy, input bytes, journal and transaction identifiers are public. [Verifier transcript and both refusals](docs/proof/input-verifier-diana.json) · [Pinned CRS and policy](docs/proof/input-policy-diana.json) · [Check the signed journal](docs/COMPAT.md#replay-the-signed-proof-check-log)

| Case | Mined block | Recorded result |
| --- | ---: | --- |
| Valid browser input | 11,097,398 | Accepted, final result in batch 83. [Payment](https://explore.qore.network/tx/C7860D4AA87593D6A799AA4E0941529678FCE567C8424A20A2A66FFECB5425E5?network=testnet) |
| Reuse from another account | 11,097,491 | Reverted. [Receipt](https://explore.qore.network/tx/CBE55D9F703A2680076B16C54B7365E1C26DED185FD744A1DF8CFAE580EA0367?network=testnet) |
| Ordinary list with unsigned attestation | 11,097,494 | Reverted. [Receipt](https://explore.qore.network/tx/A6EAFAD61976432300917729CF2BD23B0E7D7001781ABE5BE9ED5A515AA9DA4C?network=testnet) |

## Auction and OTC

Round 1’s 0.005458 QOR bid mined at block 11,133,634. Request 27 revealed winner index 2 with nodes 0 and 2. The visitor opened a 0.01 QOR refund in batch 107. On the live OTC desk, order 1 offered 0.006421 QOR for 17.560284 Cash and filled at block 11,134,102. The browser opened the proceeds and its 0.003579 QOR remainder. The two counterparties and transaction timing are public. [Browser runs and screenshots](docs/proof/apps-browser-diana.json) · [Earlier Node trade](docs/proof/apps-api-trade-diana.json)

```sh
node scripts/privacy/apps-scan.mjs /tmp/fhish-apps-scan.json \
  docs/proof/apps-browser-diana.json docs/proof/apps-api-trade-diana.json
```

For the visitor’s own published test inputs, the scan found zero matches across 9 auction and 12 OTC transactions using 8- and 32-byte words at every byte offset. Its positive control found the public deposit in deployment calldata. A losing visitor and two successful fills were observed on Diana. The earlier Diana application run also recorded the winner’s lot and an underfunded quote before a funded fill. [Diana scenarios](docs/proof/diana-e2e.json#L811) [Scan and positive control](docs/proof/apps-privacy-scan-diana.json) · [Local scenario assertions](packages/node/src/usecases/scenarios.mjs)

## Watchtower and fraud drill

The epoch replay at block 11,109,394 covered 89 batches and 1,106 posted leaves. Of these, 1,105 matched. Sequence 103 in batch 6 was the deliberately wrong result. The challenge and ruling events identify the same dispute, the invalidated range 6–8 and the 1.5 QOR payout. A later dry run at EVM head 11,111,465 read the watchtower’s index at 11,111,454, covering 90 batches and 1,112 leaves. [Epoch report](docs/proof/watchtower-epochs-diana.json) · [Dry run](docs/proof/challenge-watch-diana.json) · [Live status](https://fhish-api.201-18-198-162.sslip.io/watchtower/status)

A separate local drill exercised simulation, submission and repair at devchain block 22. Its bond, payout and block numbers belong to that fixture. [Local drill](docs/proof/automated-challenge-local.json) · [Diana workflow history](https://github.com/nickthelegend/fhish-qorechain/actions/workflows/challenge-watch.yml)

## Production suite

`scripts/load/production.sh all` runs the Foundry FFI and Node production suites with the local engine, compiled contracts and key fixture. It covers accounting, threshold reads, restart recovery, batch gas sizing, the watcher and confidential applications. The recorded combined run passed 4 production Foundry and 12 Node tests. The record also retains the earlier gas-calibration failure and its successful rerun. [Runner](scripts/load/production.sh) · [Combined run and calibration](docs/proof/use-cases-suites.json)

| Historical run | Results in the saved report |
| --- | --- |
| Original in-process devchain | 53.8 s, 81 operations, 12 inputs, 7 batches and 29 successful precompile calls. [Report](docs/proof/local-e2e.json) |
| Judge in-process rerun | 248.4 s, 614 operations, 204 transactions, 125 successful signature checks and 81 matches after repair. [Report](docs/proof/judge-in-process-rerun.json) |
| Judge Docker rerun | 926 s, 38 steps, 616 operations, 35 batches and 134 successful signature checks. [Report](docs/proof/judge-docker-rerun.json) |
| Deployment and applications | The Diana run records the token, eight application scenarios, demo Pay, Mandate, Score and the fraud drill. The two-chain bridge round trip used local chains 98001 and 98000. [Diana](docs/proof/diana-e2e.json) · [Local bridge and application run](docs/proof/use-cases-docker.json) |
| Privacy and custody | The historical audit records authorized openings in test journals, shared physical custody and missing delivery confirmations. The scanner checks its own positive controls. [Findings](docs/PRIVACY.md) · [Diana record](docs/proof/privacy-audit-diana.json) · [Run the integrity checks](scripts/privacy/check.mjs) |

For a complete fresh local scenario use the [source build and Docker instructions](README.md#run-it). The historical [full lab notebook](https://github.com/nickthelegend/fhish-qorechain/blob/c6e48b757f16a21d40a99c7f86ad2159f12bc38e/TESTING.md) records intermediate deployments and superseded budgets.

## QoreX and hosted browser checks

The official QoreX mock and Synpress sign local wallet interactions in Playwright. The hosted inspection is a separate read-only run. At 375 and 1440 px it verified the legacy 1 QOR receipt, showed the two scoring decisions and opened Quickstart. The reader visited 45 documentation pages and eight site destinations at both widths. It collected 639 rendered code samples and the snippet check compiled 497 distinct ABI methods. [Wallet test](packages/dashboard/test/qorex.spec.mjs) · [Hosted checks](deploy/web/check.mjs) · [Reader and compiler log](docs/proof/screening-tests.txt)

```sh
pnpm --filter @fhish/dashboard test:qorex
node deploy/web/check.mjs
node packages/dashboard/src/docs/checks/reader.mjs https://fhish-qorechain.vercel.app /tmp/fhish-reader
FHISH_DOCS_LIVE=1 node packages/dashboard/src/docs/checks/snippets.mjs /tmp/fhish-reader/snippets.json
```

## Packed consumer and cross-VM release checks

The supported npm install uses the three GitHub release assets. A clean consumer installed v0.1.0, imported the SDK, generated a starter, installed its release dependencies and built the contract and browser bundle. An earlier external consumer used separately packed candidate archives. Its browser Double run used chain 98000. Its Diana run used Node and private request 37. [Tagged release install](docs/proof/release-install.txt) · [Commands](README.md#install-the-release) · [Candidate-archive transcript](docs/proof/consumer-install.json)

Native receipt 84 on Diana stores application 1’s approval note at block 11,054,883. The custom native payout needs an approved governance action. Proposal 62 concerned the Fhish Native upload and closed with a rejected tally. The EVM-to-native receipt, local two-VM payment and local native RDK batch each have distinct records. [Gate](cross-vm/diana.json) · [Governance](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62) · [Two-VM payment](docs/cosmos/payment.json) · [Local RDK batch](docs/proof/rdk-67-local-replay.json)

## Compat

The compatibility compiler uses pinned Zama, Fhenix and OpenZeppelin Solidity sources. The deployed compatibility runtime and ERC7984MintableBurnable have Diana creation receipts and code hashes. The token’s transfer mined at block 11,080,809, with a recipient read in batch 66. [Source revisions and exercised overloads](docs/COMPAT.md#source-revisions) · [Deployment and payment](deployments/diana.json) · [Scenario assertions](examples/compat/scenarios.test.mjs)

Fetch dependencies with `examples/compat/fetch-references.sh` and `npm ci --ignore-scripts --prefix examples/compat`. Run `node --test examples/compat/sdk-proof.test.mjs` for the browser proof and domain tests. The extended five-scenario compatibility run uses `node --test examples/compat/scenarios.test.mjs` with a proof-enabled engine. [Browser proof test](examples/compat/sdk-proof.test.mjs) · [Compiler](examples/compat/compile.mjs)

## Recheck the documentation

From the repository root, install Python packages `markdown-it-py`, `requests` and `pypdf`, then run `python3 scripts/check-doc-links.py`. With the local dashboard on 5190 and devchain on 8645, add `--local` to verify both local examples as well. The report lists each destination and its reference documents. [Link-check output](docs/proof/link-check.txt)
