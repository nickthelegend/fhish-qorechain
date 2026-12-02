# Fhish threat model

> **Diana testnet** · TFHE (LWE), ML-DSA-87 and ML-KEM-1024 are the post-quantum layers. Input proofs use classical pairings. One operator runs all three testnet committee nodes. [Verifier transcript](proof/input-verifier-diana.json)

Fhish lets contracts on QoreChain compute on encrypted data. This page lists what it protects, from whom, how,
and where the protection stops. A limit we know about is stated as a limit, not left out.

## Diana single-operator risk matrix

The same administrator runs the coprocessor, all three committee workers and the hosted read-only watchtower. Two committee keys constitute a quorum. [Observed process identities and mounts](proof/operator-users-diana.json) · [Independent operator handoff](OPERATORS.md)

| Action | What one Diana operator can do | What a verifier can establish |
| --- | --- | --- |
| Decrypt | Use two nodes' shares to open any ciphertext in this key set, bypassing the application ACL off chain. | A signed delivery identifies its signers. Other openings can leave no public record. |
| Censor | Decline input attestations, omit service responses or withhold ciphertexts or sealed replies. | Posted operations and commitments remain visible to independent readers. |
| Stall | Stop posting batches, withhold a decryption quorum or leave a challenged batch unresolved. | Unchallenged posted batches reach finality at the recorded height. New work and disputed batches depend on service availability. |
| Forge a batch signature | A party without the registered ML-DSA-87 private key cannot forge a valid batch signature under the signature scheme's assumptions. This operator controls that signer and can sign a false result. | Settlement checks the signer, signature, execution range and Merkle root. A valid signature authenticates the posting. [Batch checks](../packages/contracts/src/FhishSettlement.sol) |
| Hide a wrong result | The operator cannot make a wrong leaf reproduce on an independent matching evaluator with the original inputs and ciphertexts. It can withhold data, disable its watcher, or use its quorum to obstruct an honest ruling. | Independent replay can show a discrepancy or missing data. A successful **on-chain** fraud ruling requires a funded challenge inside 60 blocks and two honest signatures. Without them a wrong result can finalize. A timely challenge invalidated batch 6. [Diana ruling and replay](proof/watchtower-epochs-diana.json) |

## Assets

| Asset | Where it lives | Who may learn it |
|---|---|---|
| Encrypted values (balances, amounts) | TFHE ciphertexts in the coprocessor store; handles on chain | The accounts the contract allows (ACL), via user decryption |
| The TFHE secret key | The trusted dealer generates it at setup and splits it into three additive shares. Each running node holds two shares. | The dealer during setup. The Diana operator can reconstruct it with two workers. |
| Correctness of results | Batches (digests) on chain, ciphertexts in the store | Everyone can check |
| Funds wrapped in cQOR | The ConfidentialQOR contract | Paid out only against a 2-of-3 signed, settlement-proven decryption |

## Actors and what they can do

| Actor | Trust | Can | Cannot |
|---|---|---|---|
| User | none | Encrypt locally, submit inputs, request their own decryptions | Use another user's attested input (the handle binds user and app); read others' values |
| App contract | none | Compute on handles it is allowed on | Touch a handle another contract owns (ACL) |
| Coprocessor | bonded, untrusted for correctness | Evaluate operations, attest inputs and post signed batches. A wrong result can finalize if nobody challenges it in time. | Open a ciphertext alone. A timely challenge and two honest committee signatures can invalidate a wrong result. |
| Decryption node (1 of 3) | all three workers under one administrator on Diana | Compute partials for its two shares, sign | Decrypt alone (it lacks one share); settle a payout or a verdict alone (2 signatures needed) |
| Watchtower | none, anyone | Re-run every op, challenge with a bond | Freeze finality for free (a rejected challenge forfeits the bond to the coprocessor) |
| Quantum adversary (CRQC) | — | Break ECDSA, RSA, pairings | Break the lattice layers (LWE/TFHE, ML-DSA-87, ML-KEM-1024) as far as current knowledge goes |

## Threats and defences

| # | Threat | Defence | Where |
|---|---|---|---|
| T1 | A quantum attacker forges a batch, a decryption or a verdict | Every attestation is ML-DSA-87 (FIPS 204), checked on chain by QoreChain's pqcVerify precompile; keys are pinned by keccak256 hash | `PQC.sol`, `FhishSettlement.postBatch`, `FhishCommittee.verifyQuorum` |
| T2 | A quantum attacker records sealed decryption results and opens them later | Partials for a user are sealed with ML-KEM-1024 + X25519 (QoreSeal hybrid), so breaking X25519 alone is not enough | `kms-node.mjs` `userDecrypt` |
| T3 | Harvest-now-decrypt-later on the encrypted state | Ciphertexts use the tfhe-rs 1.8.2 LWE parameter set. Its documented failure estimate is 2⁻¹²⁹·⁵⁸¹ per programmable bootstrap. | [Parameters and noise budget](PERFORMANCE.md#noise-and-correctness) |
| T4 | The coprocessor posts a wrong result | The signed operation accumulator and leaves commit to the batch. The hosted watchtower publishes replay differences. A funded watcher can challenge during the window. The committee can compare ciphertexts with encrypted equality and open one bit. Confirmed fraud invalidates the affected batch and its successors and pays the challenger. | `FhishSettlement.challenge/resolve`, `watchtower.mjs`, `kms-node.mjs` |
| T5 | The coprocessor withholds data | Calldata and events preserve the claims. Missing operands can stall replay. During a challenge, if the committee can reproduce the operation and cannot fetch the posted result, it can rule fraud. An unchallenged batch still reaches finality. | `FhishSettlement`, `kms-node.mjs` |
| T6 | A noise-only difference in a re-run punishes an honest coprocessor | The committee replays with its pinned evaluator. For available results with differing bytes, it evaluates encrypted equality on either two uint64s or two booleans and opens the equality bit. | `kms-node.mjs` `handleChallenge` |
| T7 | One decryption node is malicious or breached | It holds two of three shares: the missing share is uniformly random, so its view is independent of the key. It cannot sign a payout or a verdict alone | `engine/src/lib.rs` `deal_shares`, `FhishCommittee` |
| T8 | Partial decryptions leak key shares over time | Each partial carries uniform smudging noise in ±2^48 (Δ = 2^59 for these parameters), and nodes give partials only for ciphertexts they can justify themselves: an on-chain public request, or the eq ciphertext of a challenge they recomputed | `engine` `partial`, `kms-node.mjs` `mayServe` |
| T9 | A payout on an unsettled or forged ciphertext | `fulfill` requires a Merkle proof of the digest in a final, unchallenged batch, and 2 distinct node signatures over (request, handle, digest, value). Requests are single-use | `FhishDecryptionOracle.fulfill` |
| T10 | Replay of an attested input by another user or in another app | The input handle hashes (digest, user, app, chain, executor), and the attestation signs it | `FhishExecutor.verifyInput` |
| T11 | Decryption of someone else's value | Public decryption only for handles the requesting contract is allowed on and made public. User decryption only for handles the user is allowed on, sealed to their registered key; the user verifies node signatures | `FhishDecryptionOracle`, `client.mjs` |
| T12 | A seal key registered for someone else | Binding signed by the account's ML-DSA-87 key, and on QoreChain that key must be the account's registered key with proof of possession (pqcKeyStatus) | `SealKeyRegistry` |
| T13 | An inactive precompile silently "succeeds" | Calls require a full 32-byte answer and revert with `PqcPrecompileNotActive` otherwise | `PQC.sol` |
| T14 | Insufficient-balance leaks in transfers | `moved = select(amount <= balance, amount, 0)`: nobody, including the contract, learns whether the transfer moved anything | `ConfidentialQOR` |
| T15 | The classical EVM key of an account is stolen (Q-Day) | QoreChain's EVM window: every EVM sender needs a registered ML-DSA-87 key and a window opened by a hybrid-signed native tx; deploy with an unscoped window, then use scoped ones | `docs/DEPLOY.md` |

## Known limits, said plainly

1. **Trusted dealer.** The key ceremony (`setup.mjs`) generates the TFHE key on one machine, splits it, seals each
   node's shares to its own ML-KEM key over private pipes. The dealer processes exit, and the public file inventory and empty dealer directory are checked. Distributed key generation for TFHE is future
   work. Until then the dealer machine must be trusted during setup.
2. **Input proofs and the attestor.** The hosted Diana gateway verifies a domain-bound compact-PKE proof before signing each new input. The proof uses classical pairing assumptions. A single ML-DSA-87 signer remains trusted to perform this check, and previously issued attestations retain their original scope. The user authorizes the payment in their wallet. [Live input checks](COMPAT.md#hosted-diana-input-verification)
3. **Committee custody.** Two nodes can decrypt any value and authorize a ruling. Today the Diana operator controls all three Unix accounts and containers on one VPS. Splitting those seats among independent operators is on the roadmap. [Verified process identities and mounts](proof/operator-users-diana.json)
4. **Determinism across machines.** TFHE uses floating-point FFTs. Different evaluator builds can produce different ciphertext bytes for the same value. The committee supports encrypted equality for both uint64 and boolean results. The public watcher reports exact byte differences and records its engine hash. [Engine equality](../packages/engine/src/lib.rs) · [Hosted replay](https://fhish-api.201-18-198-162.sslip.io/watchtower/status)
5. **Smudging is argued, not proven.** 2^48 noise is far below Δ/2 (2^58) and far above the ciphertext noise at rest,
   but there is no formal proof for this parameter set.
6. **Liveness.** New batches need the coprocessor. Private openings and challenge rulings need two nodes. A posted, unchallenged batch becomes final at its recorded height even if the services go offline.
7. **Batch and decryption calldata is large.** An ML-DSA-87 signature is 4,627 bytes and a public key is 2,592 bytes,
   so settling one decryption costs about 0.5–0.7 M gas. Measured gas is in TESTING.md.
8. **The local devchain is not QoreChain.** It has the two PQC precompiles (real ML-DSA-87 via the official library)
   but no native lane, no EVM window and no consensus. The same signatures are checked against the live testnet
   precompile in `packages/devchain/test` (FHISH_LIVE=1).

## What the Diana watchtower detected

The coprocessor deliberately posted a wrong addition in batch 6 at sequence 103. A bonded watcher challenged at block 11,050,732, before the window closed at 11,050,743. Two committee signatures authorized the fraud ruling. Diana invalidated batches 6–8, paid 1.5 QOR and accepted the repaired range in batch 9. The hosted watcher is read-only. Future protection still depends on a funded challenger acting within the 60-block window. [Challenge and verdict](proof/diana-e2e.json) · [Settlement contract](../packages/contracts/src/FhishSettlement.sol)

Across batches 0–88, all 1,059 finalized leaves reproduced their posted digests on their epoch’s evaluator. The complete history also includes 47 invalidated leaves, 46 of which matched. A Linux-only replay had counted 451 differences. The Mac replay reproduced 450 of those postings. For the remaining leaf, it produced the committee’s correction. The contract binds the committed result digest. Reconstructing the execution environment also requires the operator’s build records, CPU family and thread configuration. Reviewers can rerun the early epoch on Apple M4 from public ciphertexts. [Epoch summary and evidence](proof/watchtower-epochs-diana.json) · [Independent replay instructions](../packages/dashboard/src/docs/pages/watchtower.mdx)

Diana can execute a Hando order through Cosmos `MsgExecuteEVM` without exposing its `FheOp` logs to Ethereum clients. For a gap in a posted batch, the watchtower locates the execution block using the executor’s sequence counter. It derives candidate operations from the native order calldata, earlier input handles and the token state before that block. Each recovered handle must reproduce the transition from `accAt(seq - 1)` to `accAt(seq)` and satisfy `producedBy(result) == seq`. The posting epoch’s evaluator then checks the ciphertext digest. Unsupported calls or missing evidence leave the affected operations unavailable, and a replay difference counts even when reconstruction succeeds. [Diana regression test](../packages/node/test/watchtower-native.test.mjs)

## What the Diana dealer record establishes

The active Diana key set already protects balances. Adding entropy after its creation cannot change who knew that original key. A new distributed ceremony would require a new key set and a migration of those balances. Diana therefore uses the trusted-dealer mitigation for this deployment.

In the current ceremony a short-lived dealer generates the client key, sends each node’s bundle down a private pipe, seals it to that node’s QoreSeal recipient and exits. The production path skips the test-only client-key export. A disposable rehearsal recorded dealer exit, removal of its temporary directory, and each node opening only its intended envelope. The older Diana setup originally wrote plaintext bundles. The migration checked all three against their sealed counterparts, removed the files, and retired the workstation’s opening credentials. Those observations cover the inspected files and processes. Earlier copies, backups, SSD remnants and a dishonest dealer remain outside that evidence. [Dealer implementation](../packages/node/src/dealer.mjs) · [Local rehearsal](proof/custody-ceremony.json) · [Diana custody inspection](proof/custody-diana.json)

The project deployer posted the SHA-256 of the retrospective transcript in a hybrid-signed native transaction at Diana height 11,079,968. The transcript binds the existing key-set ID, each sealed envelope’s digest and both evidence files. For independent verification, hash the exact bytes with `shasum -a 256 docs/proof/dealer-transcript-diana.json` and compare the hex digest with the memo under `tx.body.memo` in the public receipt. [Transcript](proof/dealer-transcript-diana.json) · [Diana transaction](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F3E425D55453F058975DD6E02EF110B3DD886D41D5E53C5FC194759CD6B4AD28)

## Fresh dealer rehearsal

The fresh rehearsal used a disposable local key set. The dealer sent shares through three private pipes, exited, and its empty directory was removed. Each recipient opened its own sealed envelope in memory and rejected both sibling envelopes. The harness removed the rehearsal directory, including the recipient credentials, before writing the public observations. Physical erasure and a malicious dealer remain outside these checks. The production key set continues to protect existing balances. SHA-256 of the exact transcript bytes is `77add8e15edb92ed8c48905c4082fbf1a49fdc6a1831e124d787fe9fdc8d1c0f`. The hybrid-signed Diana memo at height **11,105,359** contains that digest. [Rehearsal transcript](https://github.com/nickthelegend/fhish-qorechain/blob/main/docs/proof/dealer-rehearsal-diana.json) · [Transaction](https://explore.qore.network/tx/AB67090C917D182123CA82BCBAC9469CC00FE0E30661807FCF954D0489B9CFD6)
