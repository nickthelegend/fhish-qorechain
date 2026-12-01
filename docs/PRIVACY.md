# Fhish privacy audit

Fhish lets people compute with private amounts, bids, ballots and scores. **The deployments do not meet the full privacy claim.** The hosted Diana workers passed the at-rest and container-isolation custody checks. One operator controls their VPS and can act for a quorum. Ordinary private reads can finish before anyone confirms the envelopes on chain. The Diana test operator saved authorized plaintext openings to disk and published 27 of them in the existing end-to-end test report.

The EVM records typed handles and SHA3-256 commitments. The coprocessor evaluates TFHE ciphertexts off chain. Both runs covered all nine executor operation types, including comparison, selection, arithmetic, input verification and trivial encryption of public constants. A successful receipt establishes that the contract accepted a transaction. To check the result behind a receipt, the audit also reads the batch leaves, recomputes the Merkle root, follows each final result handle to its stored ciphertext and hashes the actual bytes. [Executor](../packages/contracts/src/FhishExecutor.sol) · [Settlement](../packages/contracts/src/FhishSettlement.sol) · [TFHE engine](../packages/engine/src/lib.rs)

## Evidence and scope

The Diana corpus covers the run in the deployment manifest through block 11,051,906. The audit read every full block from 11,050,408, selected transactions targeting or emitting events from the deployment, and included creation hashes and reverted transactions. It reconciled receipts with an independent log query. It re-executed the calls against their historical parent blocks on the live RPC. Sixteen calls followed another transaction in the same block. The comparison checks success or revert at the parent state and cannot reproduce any intervening same-block writes. Fresh chosen inputs used the original sender, target and historical application state through `eth_call`. The archive RPC executed these fresh inputs as simulations. A separate funded self-transfer produced new mined and finalized evidence on the same deployment. The historical transactions used the original scenario inputs. Fresh simulations supplied new encrypted inputs to the gateway and calldata. The fresh mined self-transfer also exercises receipts, storage, finalized ciphertexts and a sealed output. The Diana auction and poll had already closed. The bridge requires a bound contract on another live chain. [Diana deployment](../deployments/diana.json) · [Diana privacy evidence](proof/privacy-audit-diana.json)

On the local devchain the runner deploys fresh contracts, runs the repository scenarios with the real relayer and three KMS workers, and executes additional requests with distinctive 64-bit inputs. It includes a second local EVM for the bridge round trip. Both local EVMs keep their state in memory. The audit reads their state through RPC and scans the files written by the real relayer and KMS workers. The suite checks expected authorized openings, balances, vote tally, auction outcome, access refusals and settlement. [Devchain privacy evidence](proof/privacy-audit-devchain.json) · [Application scenarios](../packages/node/src/usecases/scenarios.mjs)

## Measured results

| Measurement | Devchain, destination | Diana, historical corpus |
| --- | ---: | ---: |
| Transactions / receipts / event logs | 205 / 205 / 1280 | 198 / 198 / 1195 |
| Final FHE results with a matching typed ciphertext | 643 / 643 | 601 / 601 |
| Distinct TFHE ciphertexts deserialized | 484 | 457 |
| Storage words read at the end block | 4,408 | 4,294 |
| Public openings / private requests / confirmed private requests | 11 / 29 / 3 | 9 / 33 / 3 |
| Signature checks accepted / one-bit mutations rejected | 133 / 133 | 122 / 122 |
| Distinctive plaintext marker matches | 0 | 0 |
| Client timing classifier, correct / held out | 51 / 100 | 49 / 100 |
| Gateway timing classifier, correct / held out | 9 / 24 | 7 / 24 |
| Client encryption median in ms, zero / maximum | 0.72 / 0.72 | 0.72 / 0.72 |
| Gateway median in ms, zero / maximum | 19.76 / 17.82 | 523.76 / 526.52 |
| Compact / expanded uint64 ciphertext bytes, both classes | 16,883 / 528,102 | 16,883 / 528,102 |

The bridge source contributed 5 more devchain transactions, 2 event logs, 13 storage words and a separately verified witness signature. On Diana the audit matched the deployed bytecode at 22 addresses, reconciled 175 previously recorded transaction hashes and reproduced all 176 success or revert outcomes at their parent blocks. The fresh-input replay exercised 28 combinations of application address, method and ballot value. Both live bridge peer addresses were zero.

**Fresh Diana payment.** Bob sent himself a newly encrypted test amount at block 11,054,084. All 6 result handles matched typed ciphertexts and final on-chain Merkle proofs at block 11,054,153. His balance mapping held the resulting handle. The live precompile accepted the input attestation and batch signature and rejected each changed message. The JSON records the payment and settlement transaction hashes, storage slot, ciphertext digests and proofs. [Diana evidence](proof/privacy-audit-diana.json)

**Actual private delivery.** At block 11,053,760, Bob opened three signed hybrid envelopes for Diana request 3. His expected balance matched while the on-chain confirmation bitmap was zero. A valid confirmation succeeded in simulation and a changed envelope hash reverted. Bob also opened the new self-transfer output through request 38 with three signed envelopes. It equalled his previously opened balance. The agent’s unauthorized request for that output reverted. Across the two committee experiments, each pair of distinct nodes recovered the expected value. All nine missing-share reconstructions per network gave a different value.

**Plaintext retained after opening.** The audit matched 37 entries across four operator journals to 27 distinct mined requests. The existing public test evidence publishes 27 of those openings, including balances and an applicant’s detailed score. The journal entries include an explicit value, handle and matching request transaction. [Published Diana test evidence](proof/diana-e2e.json)

**Isolated evaluator.** The prebuilt relayer container added two ciphertext operands with only the public evaluation key and one ciphertext as inputs. Both partial decryption and direct client-key decryption returned explicit missing-key errors. The run used a read-only root filesystem and disabled networking. The JSON records the image ID and output digest.

## What a plaintext search can establish

The distinctive inputs represent a transfer, bid, salary, quote, debt, score feature, allocation, limit, over-limit spend and encrypted withdrawal request. The scanner looks for the binary integer in both byte orders, packed and padded to 32 bytes. It checks case-insensitive hexadecimal text, decimal text, and numeric or string JSON representations. Positive controls exercise every marker and encoding, including mixed-case hex and quoted and unquoted JSON integers. The client starts with the chosen plaintext, so the public audit vectors in the runner itself are deliberate test inputs. A match is reported with its surface and location. No whole file, secret key or partial decryption vector is included in the evidence. [Scanner](../scripts/privacy/scan.mjs) · [Controls](../scripts/privacy/check.mjs)

Ballots have only two values. The original scenario amounts also include small integers that occur in ABI offsets, counters, padding, public constants and ciphertext bytes. The evidence records where these encodings occur. An isolated match for `1` cannot identify a vote. The independent checks inspect each mined input event, find its signed proof in calldata, bind it to its user and application, and check the result type and ciphertext digest. The cleartext in an explicitly labelled operator journal, paired with an exact handle and request transaction, **is** attributable.

The chain scan reads calldata, all receipt fields, event data and indexed topics. The storage scan uses solc 0.8.28's layouts and `eth_getStorageAt` for declared slots, packed fields, struct members, library executor configuration, dynamic contents and mapping entries derived from the scenario actors, IDs, handles and write events. Measurements describe the pinned end state. Solidity mappings have no enumerable list of arbitrary preimages, and a final snapshot cannot establish the contents of every overwritten slot. [Storage reader](../scripts/privacy/storage.mjs)

Relayer and KMS HTTP inspections cover application-layer requests and responses. The devchain observation point is the service HTTP listener. The original Diana replay used loopback production services with that deployment's keys, an isolated store and read-only access to the actual chain. The audit also scans retained Diana service logs, node ciphertext stores, relayer state and operator files. Operator logs cover their retention periods. The retained EVM journal contains the fresh settlement transaction hash, while subsequent service runs rotated their console logs. The original historical packet stream and the remote validators' disk, memory, swap, backups and logs were unavailable. A process-memory scan or a disk-forensics recovery of deleted files was outside the observed surfaces on both networks. Private key files are inventoried by role and presence. The evidence contains role and presence flags for each node.

After custody moved to the VPS, the archive reader repeated its 28 application methods using fresh attestations from the hosted gateway. Each of the three node pairs opened the archived recipient request. The rerun inspected hosted HTTP requests and responses. Its service disk and console observations cover the archived workstation files only. [December 1 rerun](proof/privacy-rerun-operator-users.json)

## Deliberate disclosures

| Flow | Public information | Reason |
| --- | --- | --- |
| Wrap, mandate funding and public backing | Sender, recipient, deposited native value or ERC-20 amount, conversion unit, resulting public reserves | The chain must account for backing. |
| Legacy cQOR unwrap | Requested units, amount actually paid, account and request ID | The original contract takes a clear request and pays native currency after settlement. |
| FhishToken unwrap and collection | The request carries an encrypted amount. The fulfilled receipt, claimable balance and public payout expose the units actually released. | The public asset cannot be released without a public amount. A failed balance check may settle to zero. |
| Bridge | Lock, mint, burn, release, recipient, peer, nonce, asset units and backing | Both endpoints must account for public reserves and reject replay. The wrapped confidential balance uses a handle. |
| Sealed auction | Fixed deposit, deadline, bidder participation, winning index and winner address | The application settles the lot and refunds deposits. A winning identity can reveal information about bids. |
| Secret Tally | Voter address and participation, closing block and final yes count | The contract enforces one vote per address and publishes the aggregate. Small electorates permit inference. |
| Credit score and salary band | Model weights, bias, threshold, band boundaries, applicant and decision bit | The lender or application acts on the decision. The applicant can open their own detailed score or salary. |
| Mandates, token, payroll, OTC, lending and airdrop | Participants, delegated rights and expiry, batch size, recipients, order IDs, eligibility or claim status, lending requirement, requested operations and timing | These data route payments, enforce permissions and prevent duplicate actions. Private economic amounts and individual payslips use ciphertext handles. |
| FHE public constants and model multipliers | Trivial-encryption operands, public scalars, type tags and wiring between handles | The executor records the public program. Anyone can reproduce a trivial encryption of a known constant. |
| Settlement and fraud disputes | Batch ranges, commitments, bonds, challenge and ruling, equality verdict and public-opening result | The network verifies finality, repays or slashes bonds, and calls the requesting application. Nodes may exchange and log a deliberately public opening before the fulfillment transaction mines. |
| Authorized private read | On-chain requester, handle, recipient-key commitment, time and optional confirmation bitmap. The authorized recipient learns the plaintext. | The KMS must determine who receives the sealed response. An ACL holder can authorize one delivery to another registered reader. |
| Test evidence publication | The existing Diana end-to-end report publishes values alongside transaction hashes and handles for 27 authorized private reads. The retained operator journals contain duplicate copies. | The operator recorded expected values to demonstrate scenario correctness. A reader of those files can learn the amounts and score without an ACL grant. |

A user's wallet address, transaction ordering, fees, calldata length, operation graph, timing and service access patterns remain observable. Authorized disclosure to a user does not imply that their local test journal is private. The Diana evidence records those journal findings separately from public contract openings.

## Threshold custody and signatures

The original devchain and Diana inventories both failed custody. Each operator workstation had three plaintext bundles, three sealed bundles and the keys to open them. Each bundle contains two of three additive LWE shares. Any two distinct bundles cover all three. The historical JSON reports preserve those findings.

During the December 1 migration, a separate process for each role opened its QoreSeal bundle with the intended ML-KEM-1024 and X25519 keys, compared it byte for byte with its legacy file, and removed that file. An unrelated recipient key failed on each bundle. All six bundles then loaded into the native engine through a private pipe. The engine checked the node index, permitted share indices, vector dimensions and public key-set ID. The workstation inventory found zero remaining plaintext bundle files under the Fhish data roots.

New ceremonies generate the client key in a short-lived Rust dealer. A separate sealing process receives three private pipes and the three recipients’ public keys. Only public TFHE material and the recipient envelopes leave its work directory. Setup waits for the two processes to exit, transfers the envelopes to their role directories, checks the public output inventory and requires removal of the empty dealer directory to succeed. These checks measure process exit and filesystem state. Historical copies, backups and forensic erasure of the six legacy files remain outside the evidence. [Dealer](../packages/node/src/dealer.mjs) · [Node loader](../packages/node/src/custody.mjs) · [Custody probe](../scripts/privacy/custody-node.mjs)

**Hosted Diana custody rerun, December 1, 2026.** The audit inspected the four healthy workers’ live Docker mounts and mount namespaces. At that inspection each worker ran as the unprivileged Node user with a read-only root, its own writable data directory, its own signing secret and read-only ceremony material. The shared mount contains three public TFHE files. Each node accepted its own sealed bundle, rejected both other nodes’ envelopes with their original associated data, and exposed zero sibling key directories. Core dumps and container swap are disabled. The Fhish deployment tree contained zero plaintext share or client-key files. The original workstation’s three Diana opening seeds and sealed bundles were removed after their VPS copies matched. The stopped Colima data disk had zero Fhish named volumes and zero plaintext share filenames in its Docker volumes. [Hosted custody evidence](proof/custody-diana.json) · [Fresh ceremony evidence](proof/custody-ceremony.json)

| Custody property | Current verdict |
| --- | --- |
| Authenticated sealing at rest and memory-only loading | PASS for the three hosted Diana nodes |
| Container isolation of shares and credentials | PASS for the four hosted role namespaces |
| Independent operator control | FAIL for the demo. One VPS administrator controls all three nodes. Independent operators on separately administered hosts are the roadmap. |

The local in-process harness holds the development identities under one test account. Its node processes demonstrate the threshold calculation. The live isolation verdict applies to the hosted containers. The earlier journal disclosures and private-delivery confirmation findings still apply.

For a private read the audit verifies committee identity, a signed envelope, its request binding, ML-KEM-1024 encapsulation and X25519 component. It checks that each pair opens the expected value. A lone node lacks one additive contribution. Filling missing contributions with zero tests one incorrect reconstruction on a known private ciphertext. An incorrect value in this experiment is a sample, not a distributional proof. An unrelated recipient key failed to open the response. Anyone with the request ID can fetch its sealed envelopes. The request binds them to the registered recipient, who holds the opening key. [Threshold probes](../scripts/privacy/threshold.mjs)

The executor verifies input attestations. Settlement verifies batches. The oracle checks a committee quorum on public openings and can verify signatures over private envelope hashes through `confirmDelivery`. Ordinary private delivery verifies in the client. Peers verify signed partial replies off chain for public openings and challenge handling. A fresh audit `eth_call` to `pqcVerify` checks a signature with the real precompile. Only a mined confirmation establishes that a private envelope receipt was recorded on chain. [Oracle](../packages/contracts/src/FhishDecryptionOracle.sol) · [Client](../packages/node/src/client.mjs) · [Committee](../packages/contracts/src/FhishCommittee.sol)

## Size and timing method

For each network key the audit encrypts zero and uint64 maximum under the same public key with the client WASM. It warms up first, randomizes order within balanced pairs and keeps the user, app and type fixed. Fresh list hashes test randomness. Expanded digests and live executor handle derivations test whether encrypting the same value repeats a handle. The gateway measurement includes input expansion, attestation, response parsing and the audit instrumentation. The Diana gateway consults the live RPC. Its timing includes those reads.

The timing classifier chooses one cutoff and direction on the first half of each run and scores only the held-out half. The audit flags at least 63 correct of 100 client classifications or 19 of 24 gateway classifications. These are finite-sample screening thresholds. The proof files contain class sizes, timing percentiles, observed scores and size sets. A short run cannot rule out a stronger classifier, a small timing effect, repeated sampling, traffic from another location or a cryptographic attack. Fresh ciphertexts and equal lengths are an IND-CPA sanity check. [Probe implementation](../scripts/privacy/probes.mjs)


### Live Unix-account separation

A subsequent audit read the live container processes’ host UIDs. Node 0 ran as `fhish-node0` (32110), node 1 as `fhish-node1` (32111), and node 2 as `fhish-node2` (32112). All three are non-login service accounts. Each owns its existing sealed envelope and opening credential in its own mode-0700 directory. Each healthy container had a different mount namespace, a read-only root, and only its role’s secret mounts. Each rejected both other nodes’ envelopes. The coprocessor used UID 1000. All three holders run on the same physical VPS, with one team administering root and Docker. A workstation, a public frontend and an RPC provider on other machines do not split this decryption quorum. [December 1 live inspection](proof/operator-users-diana.json) · [Custody transcript anchored on Diana](proof/dealer-anchor-diana.json)
