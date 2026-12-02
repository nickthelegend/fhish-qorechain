# Fhish: Post-Quantum Confidential Computation for QoreChain

Protocol whitepaper · Diana testnet study · 2 December 2026

## Abstract

A lender can check an applicant's encrypted figures and publish a decision while the applicant keeps the figures and score private. Fhish gives QoreChain contracts this ability through typed handles. The contract records a computation, a coprocessor evaluates it on TFHE ciphertexts, and a bonded operator commits the result digests to the chain. A watchtower can replay the work. A committee rules on disputed results and supplies partial decryptions for authorized reads. ML-DSA-87 authenticates protocol statements. QoreSeal delivers private replies in hybrid envelopes. [Executor] · [Settlement] · [Node] · [QoreSeal]

ZK input proofs are live on Diana. The hosted gateway checks a tfhe-rs `ProvenCompactCiphertextList` before its ML-DSA-87 signer attests the input to the executor. This input-validity proof uses pairings and has classical security. A future quantum adversary could forge input validity. That forgery alone would reveal no encrypted data. TFHE/LWE confidentiality, ML-DSA-87 protocol signatures and hybrid ML-KEM-1024 + X25519 delivery provide post-quantum protection. A lattice-based proof of knowledge is on the roadmap. [Verifier transcript] · [Accepted payment] · [Cross-account rejection] · [Unsigned-input rejection]

The original Diana run recorded **601 operations and 32 batch postings** across payments, lending, payroll, voting and other applications. By block 11,109,394 the deployment had posted 89 batches. Replayed with the evaluator build of each posting epoch, **all 1,059 finalized leaves matched**. The one difference was a deliberate fraud drill, which a watcher challenged and the committee invalidated. The cross-chain round trip has separate local evidence. Diana relies on a trusted dealer, an available watcher and one operator who runs all three committee nodes. Independent operators are on the roadmap. [Diana proof] · [Bridge run] · [Threat model]

## The problem

Encryption usually makes encrypted application state a locked box. A payroll contract can hold an encrypted salary, but to debit it from a budget it needs a way to compare and subtract. Giving a conventional server the key gives that server the salary too. Publishing the salary to an ordinary smart contract gives it to every observer who keeps a copy of the transaction.

Suppose the budget is too small. A public revert on “insufficient balance” would disclose the comparison even if the amount stayed encrypted. Fhish can compute a Boolean under encryption and use it to select the requested amount or zero. The contract records the same operations in either case. A recipient who can read their own balance can still infer whether the payment arrived. [Payment contract]

A public ledger also gives observers an archive. An adversary can collect encrypted data today and attempt to read it with a future cryptographically relevant quantum computer. This harvest-now-decrypt-later threat also applies to recorded envelopes carrying the information needed to open an encrypted balance. A separate risk is signature forgery against future state transitions. It motivates post-quantum authentication of batches and release decisions as well as protection of the encrypted data. [NIST on quantum risk]

## Cryptographic background

**Compute.** In a simplified Learning With Errors (LWE) ciphertext, a mask *a* and body *b* satisfy *b = ⟨a,s⟩ + Δm + e* modulo a coefficient modulus. The secret *s* removes the mask. The scale Δ separates encoded messages, and the small error *e* obscures the underlying linear equations. TFHE uses related polynomial constructions and programmable bootstrapping to evaluate a function while refreshing noise. Fhish uses tfhe-rs radix blocks for an unsigned integer and a Boolean type for predicates. The public server key enables evaluation. [TFHE paper] · [TFHE-rs] · [Engine]

**Sign.** ML-DSA-87, standardized in FIPS 204, authenticates a byte string. Fhish signs a domain-separated digest so that, for example, a batch signature cannot also authorize a decryption. ML-DSA's security analysis uses structured lattice problems, including Module-LWE and short-integer-solution variants. A valid signature establishes who endorsed a statement. Correctness of the statement depends on the signing policy. [FIPS 204] · [Committee]

**Deliver.** ML-KEM-1024, standardized in FIPS 203, encapsulates a shared secret under the recipient's public key. Its security is related to Module-LWE. QoreSeal combines that secret with an X25519 agreement and encrypts the payload with an authenticated symmetric cipher. TFHE, ML-DSA and ML-KEM thus draw on related high-dimensional lattice problems while serving different purposes, with separate parameters, keys and security analyses. The NIST standards cover the signature and KEM. Fhish's threshold construction requires its own analysis. [FIPS 203] · [QoreSeal] · [Threat model]

## System architecture

The chain orders operations, identifies who may use a result, and holds the evidence for accepting a public output. The large objects live off chain. A client supplies one compact ciphertext list. The coprocessor keeps its expanded form and the outputs of subsequent operations in a content-addressed store. An observer can rebuild the list of claims from chain events and check fetched objects against their digests. [Executor] · [Relayer] · [Watchtower]

![Wallet, coprocessor, executor, settlement and watchtower exchanging an encrypted input, operation log and signed claims](figures/execution.svg)

*Figure 1. The wallet submits the attestation in an application transaction. The solid paths lead to a posted claim. The dashed path opens a dispute before the batch deadline.* [Executor] · [Settlement]

**Three kinds of evidence.** The executor's operation log says which calculation an app authorized. The signed batch says which bytes the coprocessor claims are its results. The oracle receipt says which plaintext the committee released for a specific public request. Each can be inspected independently. A signed private delivery records envelope hashes and signer identities and keeps the shares off chain. [Settlement] · [Oracle]

The browser encrypts and combines private replies locally. The Rust engine implements evaluation, expansion, serialization and partial decryption. Separate Node services ingest events, sign batches, serve ciphertexts, answer decryption requests and monitor disputes. The read-only MCP interface exposes operations, inclusion paths, challenges and receipts to other clients. The QoreChain implementation builds on the pinned Fhish core and Zama's tfhe-rs. [Repository] · [Engine] · [MCP]

## Handles and access control

A handle names a particular input or expression. Two calls with identical operands can produce distinct result handles because the sequence number is part of the result identity. A handle is public and carries no decryption power by itself. The executor tracks its producer sequence and an access-control list (ACL) keyed by handle and address. [Executor]

- **External input.** The wallet encrypts under the network compact public key. The Diana relayer admits only the pinned proof scheme `fhish-tfhe-zkv2-1`, verifies the knowledge proof against its pinned key, CRS, type and user/app domain, expands one value, stores the serialized ciphertext and signs its digest and typed input handle, bound to chain, executor, user and app. The public gateway also journals the pairing check with a signed verdict and a digest of the submitted proof. Anyone can verify the journal and rerun each check. [Proof journal] The app calls `FHE.fromExternal` with the user's identity supplied by the calling context. Admission records an input operation and returns a fresh working handle. [FHE library] · [Relayer] · [Engine]
- **Computed result.** The executor derives a 32-byte identifier from the chain ID, executor address, next sequence, opcode and operands. In its trailing bytes it places the type (0 for Boolean, 5 for unsigned 64-bit integer) and the handle version (1). It requires known, correctly typed operands and a grant to the calling contract. The caller receives the output grant. [Executor]
- **Delegation and release.** An allowed address can grant another address access or flag a handle for public decryption. Executor grants persist for that handle. Token-level view grants, auditor rotation and one-request deliveries let an app narrow future access. A previously authorized reader retains what they received. An app composing across contracts must grant the next contract access to the particular handle it passes. [Executor] · [Oracle] · [Token guide]

## Symbolic execution and the coprocessor

For an encrypted payment, the app builds the expression `moved = select(amount <= balance, amount, zero)` and uses that result to debit and credit the balances. EVM execution can return new handles in the same transaction. The relayer subsequently consumes ordered `FheOp` events, resolves each operand to its stored ciphertext, and invokes the engine. Unsigned add, subtract and public-scalar multiply wrap modulo 2⁶⁴. Comparison, equality, maximum and encrypted selection support the control decisions in these applications. A trivial encryption exposes its public constant in the log. [Payment contract] · [FHE library] · [Engine]

The content identifier is SHA3-256 over the type byte followed by the tfhe-rs serialization. Dependencies and results can therefore be checked at the byte level. The relayer checkpoints progress, consults the on-chain next sequence before posting, and recovers mined batch leaves if a receipt was lost. The service recovery test interrupted it both during evaluation and after mining. Previously admitted operations could then be reconciled with their original handles. [Relayer] · [Testing]

## Signed batches and Merkle settlement

For every operation the executor updates a running Keccak-256 accumulator over the ABI encoding of the previous accumulator, sequence, opcode, three operand fields and result handle. A batch covers the contiguous range from the settlement contract's `nextSeq` through its proposed end. The executor supplies the accumulator at that end. This binds the result commitment to the chain's ordered program. [Executor] · [Settlement]

**Constructing the root.** For sequence *i*, result handle *h* and ciphertext digest *d*, the leaf is the Keccak-256 hash of the Keccak-256 hash of `abi.encode(i, h, d)`. Internal nodes hash two sibling hashes in ascending order. An unpaired node advances to the next level unchanged. The engine's SHA3-256 digest identifies ciphertext bytes. Ethereum's Keccak-256 builds the tree and hashes the statement that ML-DSA signs. The hash functions have distinct encodings and must be kept distinct in an independent verifier. [Shared encoding] · [Engine] · [Settlement]

**Admitting a claim.** The designated coprocessor account needs a positive bond. It sends every result handle and digest, its public key and an ML-DSA-87 signature. The contract checks the range, leaf count and producer sequence for each handle, rebuilds the root, checks the pinned signer key and verifies the signature over domain, chain, settlement address, batch ID, sequence bounds, accumulator and root. Anyone can recover the leaves from calldata or `BatchLeaves`. Diana publishes the evaluation key and content-addressed ciphertexts through a read-only archive. An independent watcher retrieved and hashed 787 distinct objects across 87 posted batches. It replayed all 69 operations in final batches 84–86. [Public replay] [Settlement]

**Using a claim.** Posting advances the next sequence immediately. A batch becomes eligible for `verifyResult` once its own challenge window expires with status pending. The verifier checks the handle's producing sequence, batch range and Merkle path. This is evidence of inclusion in an accepted claim. Any watcher can replay the FHE arithmetic. Diana’s single committee operator controls the ruling quorum. Finality is checked per batch. Apps relying on a chain of dependent results also rely on timely dispute resolution of earlier claims. [Settlement] · [Oracle]

## The watchtower and the fraud-proof game

A watcher reads the executor log and batch leaves from the chain. It checks an input against its attested digest or evaluates an operation against the posted operand ciphertexts. A matching serialized result closes that replay check. The Rust build pins tfhe-rs 1.8.2 and forces a particular FFT algorithm to remove one source of run-to-run variation. Different compilers, builds, CPUs or thread counts can still round floating-point transforms differently. Equivalent plaintexts can therefore produce different output digests. The next section replays the Diana history by evaluator epoch. [Watchtower] · [Engine build] · [Docker proof]

| Stage | Decision and consequence |
| --- | --- |
| Challenge | Before the deadline, anyone can submit the exact bond, disputed sequence, handle, posted digest and inclusion path. The contract freezes the named batch. Diana configured a 60-block window, a 0.5 QOR challenge bond and an initial 1 QOR coprocessor bond. |
| Re-evaluate | Committee nodes reproduce the operation. Equal digests clear the claim. If the digests differ and the posted result is available, nodes evaluate encrypted equality and threshold-open its single bit. The current engine handles both integer and Boolean equality in this path. |
| Rule | The committee signs the same challenge ID, batch, sequence, posted digest, verdict and recomputed digest in the settlement domain. A quorum resolves the challenge. Unavailable posted output on the mismatch path can yield a fraud verdict. Unavailable operands can prevent replay itself. |
| Settle bonds | A rejected challenge pays its bond to the coprocessor and restores pending status. A fraud ruling invalidates the disputed batch and later postings, rewinds the next sequence to the batch's start and pays the challenger both bonds. The coprocessor must replenish its bond to post a replacement. |

The contract enforces the inclusion, timing, signature and payout rules above. Committee nodes perform the equality calculation off chain. The scanner records missing operands as unavailable and continues. A timely challenge and a responsive quorum are operational requirements. [Watchtower] · [Node] · [Engine] · [Settlement] · [Manifest]

**Two observed outcomes.** On Diana, operation 103 in batch 6 drew a challenge. The ruling invalidated batches 6 through 8, rewound to sequence 102 and paid 1.5 QOR including the returned challenge bond. Batch 9 replaced the range. At the recorded rescan all 201 checked operations matched. In the Docker experiment a macOS build reported 48 byte mismatches among 83 checks. Its challenge was rejected after pinned-build re-evaluation, and the challenger forfeited its bond. [Diana ruling] · [Diana proof] · [Docker proof]

## Replay by evaluator epoch

TFHE evaluation uses floating-point FFTs, so ciphertext bytes are specific to the build and platform that produced them. Diana has two posting epochs. Batches 0–48 were posted from an Apple M4 workstation build. From batch 49, starting at sequence 696, the Linux VPS build posts. Settlement V1 records each ciphertext digest without the evaluator that produced it, so the batch ID selects the build for replay. Input rows hash the attested ciphertext bytes. Computation rows rerun the operation on the operand digests from that posting. [Epoch replay] · [Evaluator builds] · [Manifest]

| Posting build | Batches | Leaves | Matched | Differences | Unavailable |
| --- | ---: | ---: | ---: | ---: | ---: |
| Apple M4, Darwin arm64 | 0–48 | 742 | 741 | 1 | 0 |
| Linux x86-64 VPS | 49–88 | 364 | 364 | 0 | 0 |
| Total at block 11,109,394 | 89 | 1,106 | 1,105 | 1 | 0 |

Replaying each epoch with its own build gives **zero finalized differences**. All 1,059 leaves in the 86 finalized batches matched, and 46 of the 47 leaves in invalidated batches matched. The one genuine difference is the deliberate fraud drill. Corrupt mode added seven to operation 103 in batch 6. A funded watcher challenged at block 11,050,732, eleven blocks before finality. The ruling at 11,050,750 invalidated batches 6–8 and paid the challenger 1.5 QOR. Batch 9 posted the correct digest. A later dry run at block 11,111,465 checked 1,112 leaves across 90 batches and found only this historical drill. [Epoch replay] · [Diana ruling] · [Challenge watch]

**The cross-build comparison stays published.** Applying the Linux evaluator to both epochs produced 655 matches and 451 differences. The archived public response keeps those figures, and the live service keeps the Linux comparisons for early batches under `crossBuildComparison`. The workstation replay reproduced 450 of those postings. For the remaining leaf it produced the committee’s correction. For sequence 103, changing only the Rayon thread count from two to four on the same Mac binary and operands changed the output bytes. [Cross-build comparison] · [Workstation outputs] · [Epoch replay]

| Epoch | Source and toolchain | Threads | Engine SHA-256 |
| --- | --- | ---: | --- |
| Workstation, 0–48 | `87193a1`, `aarch64-apple-darwin`, Rust 1.94.0, Xcode 26.5 | 2 | Replay `8623e0d0…a116c`. The posting executable’s hash was not recorded. |
| VPS, 49 onward | `b80a968`, `x86_64-alpine-linux-musl`, Alpine Rust 1.96.1-r0 in a digest-pinned `node:24-alpine` image with 39 pinned packages | 1 | Producer and replay `a44661cd…86abb` |

**Residual.** A watchtower must replay each batch with the build that produced it. The source revision, Cargo.lock hash, toolchain, target, image digest, package pins and thread count are therefore part of the protocol, and the manifest publishes them as `evaluatorEpochs`. Two clean runs of the workstation rebuild from empty stores reproduced all 742 digests. The workstation replay runs on Apple M4, and a byte-identical rebuild needs the original absolute Cargo home path. [Evaluator builds] · [Manifest] · [Workstation outputs]

## Threshold decryption and QoreSeal delivery

The 2-of-3 scheme starts with a dealer who extracts the LWE secret *s* for ciphertexts at rest. Coefficient by coefficient, it draws independent uniform shares *s₀* and *s₁* and sets *s₂ = s − s₀ − s₁* modulo 2⁶⁴. It seals a different pair of shares to each node. On Diana, one operator holds all three seats. Any two nodes cover all three indices. One node's pair in isolation is independent of *s* under uniform sampling. This is replicated additive sharing. It requires no polynomial interpolation. [Engine] · [Ceremony]

![Three nodes hold overlapping pairs of shares. Any two can deliver partials to an authorized reader](figures/threshold.svg)

*Figure 2. Nodes transmit partial dot products for this ciphertext. The long-lived key shares stay at their nodes.* [Engine] · [Node]

For block *k*, a partial for share *j* is *⟨aₖ,sⱼ⟩ + eⱼₖ*. The combiner subtracts one partial per share from the ciphertext body *bₖ*, rounds to the nearest encoding interval Δ, then recomposes the integer from the radix digits. The implementation samples each extra noise term uniformly within ±2⁴⁸, with Δ = 2⁵⁹ for these parameters. Independent observations of a replicated share may differ by up to 2⁴⁹ on the torus. A pair of responders cross-checks one overlapping share. With all three responders every share has a duplicate. This checks consistency within a tolerance. A signature alone cannot establish the correctness of a singly observed partial. The repeated-release privacy of this smudging scheme remains an open analysis. [Engine] · [Shared encoding] · [Testing]

In the engine boundary tests, each node pair opened all 16 test results, for 48 comparisons. The test also detected six mismatched replicated partials. These were engine-generated partials from different ciphertexts. A separately operated malicious node was outside that experiment. [Testing]

### Public receipts and private reads

**Public receipt.** An authorized app flags a selected output for publication and requests a callback. Nodes fetch its final ciphertext, combine partials and sign the request ID, handle, digest and plaintext in the oracle's chain-and-contract domain. The oracle verifies a final Merkle path and distinct committee signers, marks the request used, stores the value and signer bitmap, then attempts the callback. It records callback success separately. A public receipt can authorize an unwrap or publish a decision bit. [Oracle] · [Node]

**Private read.** An ACL holder requests delivery to itself or authorizes a specific registered reader. The event commits the reader, handle and recipient KEM key hash. Nodes wait for settlement, fetch and hash-check the ciphertext, then seal their partials, block bodies, type and encoding to that reader. The envelope binds the chain and purpose, with request ID, handle and wallet address as associated data. Each node signs the envelope hash in the request's oracle domain. The wallet checks committee identities and signatures, opens the envelopes, checks agreement and combines locally. An optional on-chain confirmation records the distinct signers for that delivery. It provides evidence of signed envelopes, without attesting that a person actually opened them. [Oracle] · [Node] · [Client]

QoreSeal's hybrid mode combines ML-KEM-1024 with X25519 and protects the payload with AES-256-GCM. The Fhish registry checks an ML-DSA-87 signature binding the recipient keys to the account. On Diana it also checks that the signing key matches the chain's proven registration. Theft of the reader's long-lived private keys can compromise archived envelopes addressed to that reader. [Registry] · [QoreSeal] · [Manifest]

**A release on Diana.** In the Pay scenario, Alice and Bob opened their balances with nodes 0 and 1. The original test harness disclosed the two private openings. The first public report exposed 27 test openings. Commit `e8acbdc` redacted nine reports on December 1, but earlier Git revisions still disclose the values. Bob then requested a withdrawal. At block 11,050,668 the public oracle settled 1,000,000 units with signer bitmap 3, identifying the same two nodes. Anyone can inspect that withdrawal on chain. [Diana proof] · [Privacy audit]

### Custody on Diana

On testnet one operator runs all three committee nodes, in separate Unix accounts and containers on one VPS, together with the coprocessor and the hosted watchtower. Any two nodes form a quorum, so this operator can open any ciphertext in the key set and sign any ruling or release. A trusted dealer created the key. The SHA-256 of the retrospective custody transcript is in a hybrid-signed Diana memo at height 11,079,968, and that of a fresh disposable rehearsal at 11,105,359. `scripts/verify-ceremony.mjs` checks both transcripts against the chain. These records cover the inspected files and processes. They cannot exclude a dishonest dealer or retained copies. [Ceremony verification] · [Custody audit] · [Threat model]

Independent seats are the roadmap. The handoff guide moves seat `node1` or `node2` to a separate administrator with that seat’s signer, ML-DSA and KEM seeds and sealed share bundle. The moved worker checks the chain, role address, key set and on-chain committee key before serving. Moving one seat still leaves the original host with two seats and a quorum. Earlier copies of credentials could still open old ciphertexts. [Operator handoff]

## EVM, Cosmos and cross-VM integration

**EVM execution on Diana.** Applications inherit `FhishApp` or configure the executor for `FHE.sol`. On EVM chain ID 9800, the PQC verification precompile at `0x0A01` checks ML-DSA-87, and `0x0A02` supplies account key and possession status. The wrapper checks return sizes because an inactive precompile can return success with empty data. For ordinary EVM senders, the native account opens a hybrid-authorized transaction window bounded by block height, transaction count and spend. Diana deployment used unscoped windows for contract creation and target-scoped windows for routine calls. An already-open window still confers the EVM authority within its limits. QoreChain's published mainnet precompile status must be checked independently. [PQC wrapper] · [Precompiles] · [Windows] · [Deployment]

**Cosmos account and contract paths.** The native Cosmos SDK lane registers account keys and verifies native hybrid transactions using secp256k1 and ML-DSA-87. The native ledger in the Diana proof includes key registration, funding and window operations. A contract running under CosmWasm has a different ABI, caller identity and storage namespace. An EVM Merkle path or input attestation has a different verification domain. The 601-operation Diana study measured the EVM executor. Fhish Native, described below, brings the same evaluation to CosmWasm. [Native signing] · [Native implementation] · [Diana proof]

**Calling across lanes.** A CosmWasm contract can send `MsgCrossVMCall` with itself as sender, an EVM target and ABI-encoded payload. The EVM sees the last 20 bytes of the native contract address. An integration must grant handles to that identity and bind external inputs to the actual EVM app and user seen at admission. A synchronous call can obtain an operation handle immediately. Either synchronous or queued dispatch still leaves TFHE evaluation and result settlement asynchronous. A native contract acting as itself has different window rules from an account using an authz grant. [Cross-VM reference] · [Native development]

In the reverse direction, the Diana bridge precompile at `0x0901` permits a plain EVM call to an allowlisted CosmWasm target, subject to chain parameters. A revert unwinds the nested call. A native contract reached this way cannot call back into the EVM. The repository's DecisionGate illustrates the direction. It reads an applicant's settled score decision and can pass a release call to a designated native grant contract. That contract checks the gate identity and pays its configured beneficiary once. This integration source is separate from the published Diana scenario ledger. Its cross-chain token bridge is a separate application with a separate witness. [Cross-VM guide] · [Decision gate] · [Diana proof] · [Bridge guide]

## Fhish Native on CosmWasm

Fhish Native is one Wasm upload instantiated as token, settlement and oracle. A sender encrypts once under the Fhish compact public key. The Solidity token and the CosmWasm token accept the same compact ciphertext, and both journals are evaluated by the same tfhe-rs 1.8.2 coprocessor with the same server key. Each settlement checks ML-DSA-87-signed batches from the configured coprocessor. The native signer hashes length-prefixed fields with SHA-256 and the contract verifies pure ML-DSA-87 inside Wasm, because QoreChain’s PQC module exposes no contract-callable verifier for detached messages. Native settlement trusts its coprocessor for correctness. The EVM deployment has the separate bond and dispute game. [Native guide] · [Native implementation] · [Native signing]

**Parity run.** Alice wrapped 5 QOR and sent Bob an encrypted 1.5 QOR. The local EVM, cw-multi-test and a private QoreChain v3.2.10 validator processed the same compact input. Two members opened **3.5 QOR for Alice and 1.5 QOR for Bob** in each run. The validator charged 1,391,915 SDK gas to settle the payment’s seven results in a hybrid-signed transaction. The Cosmos side rejected an altered batch signature and a replay. A separate two-member withdrawal paid 1,000,000 units. [Native parity] · [Private validator]

| Native path | Status |
| --- | --- |
| Public Diana deployment | Awaits governance. Proposal 62 to store the 368,440-byte release was rejected at block 11,089,902 with zero voting power on every option, below the 33.4% quorum. The 10 QOR deposit was refunded. A scan of all 870 Diana code records found no matching checksum. |
| Cross-VM receipt | Native receipt 84 shows the EVM-to-native path. The EVM decision gate recorded application 1’s approval in an existing receipt book at block 11,054,883. A custom grant payout still needs governance approval. |
| RDK publication | BLOCKED by stake. Publishing batch 67’s 736-byte digest payload needs 10,000 test QOR in `x/rdk`, 1,000 in `x/multilayer` and fees. Diana’s signed simulation returned `rollup not found`. A local single-validator chain accepted the identical payload at height 8. |

[Governance] · [Cross-VM record] · [RDK]

## Security analysis

| Adversary or failure | Guarantee and remaining exposure |
| --- | --- |
| Chain observer or archive operator | TFHE hides encrypted operands subject to the assumed hardness of its lattice problems. Senders, app addresses, operand relationships, lengths, opcodes, public scalars, timings, ACL changes and selected public outputs are visible. Deposits and public exits can link activity to a wallet. |
| User, reader or app | Domain binding prevents using an attestation under a different user, app, executor or chain. ACL holders can delegate or publish their handles. The gateway verifies knowledge of a correctly encrypted input. The executor checks its attestation. A salary or other real-world claim still needs independent evidence. |
| Faulty input service or evaluator | The coprocessor has the public server key and can evaluate without key shares. Its signature identifies its claim. A watcher needs the correct key set, the producing evaluator build, retrievable operands, bond, chain access and time before expiry. A missed challenge can let a wrong claim mature. A withholding operator can delay new inputs and results. |
| Compromised dealer, nodes or reader | The initial dealer sees the full key. One node alone lacks a share and cannot form a quorum. The Diana operator controls all three nodes and can use any two to reconstruct the secret or sign arbitrary releases and rulings. A reader who has opened a value can keep or disclose it. |
| Censorship, outages or stalled disputes | The chain, coprocessor and stored ciphertexts must be available for new work. A posted unchallenged batch ages by block height. A dispute or a decryption needs a functioning quorum. No protocol deadline forces absent nodes to rule. Events can reconstruct claims, while a lost ciphertext store needs a separate recoverable copy. |
| Quantum-capable adversary | State encryption (TFHE/LWE), protocol signatures (ML-DSA-87) and hybrid delivery (ML-KEM-1024) have lattice-based components. Input-validity proofs are pairing-based and classical. Forging one would not reveal encrypted data. The design also uses symmetric cryptography, hashes, classical EVM keys, and client and chain software. Compromise at setup, at the wallet or within an authorized window can bypass the cryptographic protections. |

The distinction between authorizing an operation and authorizing disclosure matters in practice. In the local mandate run, the agent submitted payments and its read request was refused. A colluding payee could still compare balances before and after a payment. In voting, a unanimous published tally can identify votes in a known electorate. In scoring, repeated public decisions can narrow the range of an applicant's inputs. The application and its public outputs determine these inference risks. [Threat model] · [Testing] · [Application guides]

A signed batch gives the watcher the data it needs to identify the claim. A live honest watcher plus an honest, available quorum is the operational correctness assumption. The agreement test for replicated shares and the engine's smudging margin are implementation checks. Security against malicious participants still needs a proof. [Settlement] · [Shared encoding] · [Engine]

## Input admission and liveness on Diana

**Input admission.** The gateway pins the proof scheme `fhish-tfhe-zkv2-1`. A client declares it in the `scheme` field of `POST /input`. An admission service on the private ingress bridge rejects any other value before the request reaches the verifier, and the route fails closed if that service is down. The verifier independently derives the proof’s binding to the scheme, chain, executor, user, app and type, checks the compact-PKE proof and signs its journal entry. A hybrid-signed Diana memo at height 11,096,043 commits to the verifier’s configuration. Payment receipts walk the executor events back to every input and label each proven one “tfhe-rs compact-PKE (pairing, classical)”. Inputs mined before that anchor, as in batches 72, 73, 79 and 80, are labelled as predating it, with only the attestation evidenced. These knowledge proofs are pairing-based, not post-quantum. TFHE (LWE), ML-DSA-87 and ML-KEM-1024 are the post-quantum layers, and the verifier is trusted to run its check off chain. [Input admission] · [Receipt labels] · [Compatibility]

**Per-batch gas.** The worker simulates the exact ML-DSA-signed batch, adds 20% plus 5,000 gas and caps the limit at the previous ceiling. Before this change, retained logs show 143 failed attempts to post batch 87 with 0.284651 QOR available against 0.413400 required upfront, until a 2.0 test QOR transfer. For batch 89 the estimate was 389,716 gas. The upfront requirement fell from 0.407040 to 0.062627 QOR and the receipt charged 0.043843 QOR. [Hosted worker] · [Latency record]

| Signed-out payment, batch 89 | Measured |
| --- | ---: |
| Click → transfer mined | 9.7 s |
| Transfer → batch posted (9 blocks) | 13.0 s |
| Posted → final (60 blocks) | 88.3 s |
| Final → balance opened in the browser | 16.0 s |
| Click → verified opening, replies from all three nodes | 127.0 s |

The payment reached its batch 22.7 s after the click. Most of the remaining wait is the 60-block challenge window. Settlement rejected the result proof one block before finality and accepted it at the final block. In the later batch 90 payment the balance opened about 128 s after the click. One evaluator with one Rayon thread ran under a 0.8-vCPU quota and evaluated the six operations in 4.288 s. [Latency record] · [Film review]

**Challenge watch.** A GitHub-hosted workflow starts every five minutes, and each job polls for five minutes at 15-second intervals. It compares the hosted replay with Diana’s batches, finality and challenge transactions at one RPC block and fails on a finalized difference, a missing challenge or an incomplete check. The automated challenger uses a dedicated address funded with 0.8 test QOR. Its classical and ML-DSA keys are held only as a GitHub Actions secret. Only complete, recent replay data from the pinned Linux build for batches 49 onward can trigger it. It checks the posting transaction, rebuilds the Merkle proof, simulates the challenge, submits the 0.5 QOR bond and checks the mined event. A local devchain drill mined such a challenge and the committee invalidated the batch. A Diana challenge must land inside the 60-block window. GitHub queues scheduled runs and can leave gaps between them, which is a stated limit. The recomputed digest also comes from the hosted watchtower, which the same operator runs. [Challenge watch] · [Automated challenger]

## Performance measurements

**Compute time and latency.** The in-process and Docker fixtures use a local EVM with the real QoreChain signature library. The production-suite recovery measurement used an Apple M4, Darwin arm64 and tfhe-rs 1.8.2. The earlier engine measurements identify an Apple M-series laptop, the 2_2 parameter family and compiler optimization level 2 for tfhe. “Operation” here is a recorded executor operation in that workload. Imports and public constants count alongside arithmetic. It is neither a bootstrapped-gate count nor a transaction count. [Testing] · [Relayer]

| Recorded workload | Operations | Evaluation time | Evaluation rate | Whole scenario |
| --- | ---: | ---: | ---: | ---: |
| In-process payment, mandate, score and dispute | 81 | 12.602 s | 6.43 ops/s | 53.8 s |
| Local extended application suite | 614 | 109.695 s | 5.60 ops/s | 191.1 s |
| Containerized extended application suite | 616 | 203.954 s | 3.02 ops/s | 337 s |

Rates are derived as `coprocessor.evaluated / (coprocessor.evalMs / 1000)`, rounded to two decimal places. This counter times the relayer's operation processing. Scenario duration also includes transactions, waits, decryption and replay. The containerized extended workload includes a cross-build challenge. Its watchtower, running the pinned image, replayed 616 operations with zero mismatches across 26 valid batches. These are individual recorded runs. [Local proof] · [Bridge run] · [Extended Docker run] · [Replay]

**Admission and recovery.** In the separate concurrent-payment test, 36 transfers produced 216 operations. From first submission through the recovered final proof took 46.021 s, or 4.69 ops/s, including two relayer interruptions. Admission p50/p95 was 60/79 ms. Submission-to-recovered-proof p50/p95 was 45.454/46.021 s. Admission measures when the chain accepts a request. Proof latency measures when its verified result becomes available. Diana's window is measured in blocks, so these local seconds cannot predict a live finality deadline. [Testing] · [Manifest]

**Inputs, keys and stored ciphertexts.** Under the earlier input policy, local WASM encryption of one unsigned 64-bit input took 5 ms and produced a 16,883-byte compact list. Expansion took 2 ms in the in-process trace. The fetched compact public key was 33,034 bytes. The test report records 4.8 s for key generation, a 180.6 MB server key and about 1.7 s for an integer add, subtract, comparison, select, maximum and equality together. [Local proof] · [Testing]

For the Diana run, counting the stored, type-prefixed bytes and verifying SHA3-256 against the posted digest gave **16,594 bytes** for the expanded Boolean input at sequence 8 and **528,102 bytes** for the expanded integer at sequence 26. These are two measured objects. The ordered input events and batches 1 and 2 identify them for a verifier with access to the ciphertext store. [Diana proof] · [Manifest] · [Engine]

## Gas and testnet evidence

| Action | Local devchain | Diana testnet |
| --- | ---: | ---: |
| Deploy executor | 1,482,765 gas | 1,482,765 gas |
| Deploy settlement | 1,616,665 gas | 1,616,665 gas |
| Deploy decryption oracle | 908,806 gas | 1,253,248 gas |
| Post a signed batch | ≈360,000–567,000 gas (2–34 ops) | 357,016–866,778 gas (32 postings) |
| Fulfill a public read | ≈680,000–700,000 gas | 682,231–706,080 gas (9 receipts) |
| Register a recipient key | 365,930–366,122 gas | 371,886–371,994 gas (3 registrations) |
| Submit an encrypted score application | 1,750,207 gas | 1,755,252–1,755,742 gas (3 calls) |

The local deployment and application values come from the in-process trace and the gas table in the test report. Diana deployment values are creation receipts in the manifest. Diana action ranges are the minimum and maximum successful `evmTransactions[].gasUsed` for `postBatch`, `fulfill`, `register` and `submit`. The runs use different deployment revisions and batch mixes. These are observed gas amounts, independent of the fee paid per unit of gas. [Local proof] · [Testing] · [Manifest] · [Diana proof]

ML-DSA-87 has a 2,592-byte public key and a 4,627-byte signature. QoreChain prices verification at 25,000 gas plus 8 gas per byte of ABI call input. A batch amortizes one signature across its leaves, but calldata, event data and per-leaf checks still grow with batch size. A public release carries multiple signatures and an inclusion path. In the local payment trace, Alice's encrypted transfer used 847,800 gas. On Diana the recorded challenge and ruling consumed 180,303 and 533,290 gas respectively. [FIPS 204] · [Precompiles] · [Local proof] · [Diana proof]

**Local settlement capacity.** A later stress run mined a 3,809-leaf batch using 29,516,224 of 30,000,000 gas (98.38%). A 4,354-leaf submission settled in two contiguous batches of 2,177. The fixture used repeated TFHE Boolean constants to isolate settlement gas from private arithmetic throughput. [Testing]

**Extent of the live run.** At block 11,051,906 the executor had recorded 601 operations, the settlement cursor was 602 and the batch log contained 32 postings including replacements. The live proof records 22 verified contract instances. The proof reconciles 198 unique EVM receipts and 37 native receipts including setup, deployments and expected refusals. It marks 14 scenarios passed and the cross-chain round trip blocked. The manifest gives source commit `7776f24` for the deployment build. The original payment token predates the supply cap. The hosted Pay application now uses a replacement whose full deployed bytecode matches the supply-cap revision `68bef23`, verified at block 11,079,044. [Manifest] · [Diana proof] · [Deployment]

## Applications

**Payments and confidential tokens.** In Pay, a holder wraps QOR, transfers an encrypted amount and requests an unwrap. The oracle settles the selected withdrawal amount before funds are paid. The general token adds standalone issuance and burn, encrypted allowances, expiring operators and native or ERC-20 converters. An auditor can request a signed delivery for a movement. A holder can authorize a viewer for their balance. Deposits, underlying approvals and completed withdrawals remain observable. [Payment contract] · [Token guide]

**Payroll and airdrops.** Payroll debits each employee's actual payment under one employer run ID. The employee can open their amount, and an authorized auditor can receive a sealed payslip. An underfunded line moves zero. The transaction still identifies the employer and employee list. In an airdrop, the sponsor escrows a confidential allocation per named recipient and the contract allows one claim. Eligibility and claim status are public. [Payroll] · [Airdrop]

**Delegated spending.** SpendMandate lets an agent submit payments against an encrypted remaining limit. MultiLimitMandate also constrains individual payments and cumulative spend per approved payee. Only the amount actually moved reduces the budgets. The owner can inspect the remainder. The agent and payee addresses, attempts and permission changes remain visible. [Mandate]

**Sealed auctions and OTC trades.** Bidders post a common deposit and submit encrypted prices. At close, the auction releases the winning bidder index, pays the seller the winning price in confidential tokens and returns the losing deposits. The winning identity and its implied ordering become public. In an OTC order the maker names a taker, escrows the base asset and gives the taker access to inspect the terms. Encrypted equality conditions the base leg on an exact quote payment. Both legs execute in one EVM transaction. A failed fill leaves escrow available for retry. [Auction] · [Swap]

### Credit, voting and conditional transfers

**Lending and credit decisions.** The lending pool applies a public collateral requirement to encrypted collateral and debt. An excessive borrowing request pays zero. A price-parameter change can make a position liquidatable. The lender controls the requirement and bears any shortfall. EncryptedScore instead evaluates a public weighted model on private features. The applicant can open the score, while the public learns the decision. SalaryBandScore adds inclusive earnings-band checks. In the Diana demonstration, the lender saw an approval for Alice while her wallet opened a score of 840. The model checks submitted data and requires a separate source to establish its provenance. [Lending] · [Score] · [Diana proof]

**Voting.** Secret Tally accepts a Boolean ballot before the closing block, prevents repeat voting by an address and accumulates an encrypted yes count. Anyone can request publication of the final count after close. Participation is observable, and one-address-one-ballot assumes an external eligibility policy when a poll needs one-person-one-vote. [Voting]

**Inheritance.** In the standalone bequest example, the owner escrows encrypted token units for a named heir. Only that heir may claim once the public unlock block is reached. The amount stays encrypted through transfer. The owner, heir, deadline and claim status are public. This example has its own contract and tests outside the Diana scenario ledger. [Inheritance]

**Cross-chain conversion.** A source escrow locks QOR and a separately keyed ML-DSA witness attests a finalized outbound event. The destination checks both domains, endpoints, recipient, units and nonce, then routes issued receipts through a confidential wrapper. Returning funds requires a settled unwrap, burn and witnessed release. The witness's view of source finality is an additional trust assumption. Boundary amounts and addresses are public. The local proof follows the full round trip. Diana deployed both endpoint types and the wrapper, but the studied run lacked a bound peer on the other chain. [Bridge guide] · [Bridge run] · [Diana proof]

## Comparison with other systems

| System | Where applications compute | How a reader or contract obtains assurance |
| --- | --- | --- |
| Fhish on QoreChain | Solidity records a typed expression. A tfhe-rs coprocessor evaluates it and publishes signed leaves. | The host chain checks ML-DSA attestations, batch inclusion and a replay challenge ruled on by a committee. Replicated shares support private delivery through QoreSeal. A dealer initialized the demonstrated committee. [Settlement] · [Node] |
| Zama fhEVM | Host contracts emit symbolic operations. Coprocessors evaluate FHE and coordinate through a Gateway. The protocol includes proofs of knowledge for user inputs. | Zama describes a threshold MPC key management service for distributed key generation and decryption. Its input proof and its key ceremony address different questions from Fhish's evaluator signature and dealer ceremony. [Zama coprocessor] · [Zama KMS] |
| Fhenix CoFHE | EVM contracts emit tasks into a pipeline for input validation, queued FHE execution and publication. | Fhenix's launch disclosure describes a tfhe-rs engine it operates, partner-held key shares and TEE-gated access. It describes independent threshold parties, distributed key generation and staked execution as later stages. [CoFHE architecture] · [CoFHE launch model] |
| Inco Lightning | Inco describes a private rollup that uses a trusted execution environment (TEE) to provide confidential computation to applications on existing chains. | Hardware isolation and attestation are part of its compute trust boundary. In Fhish the evaluator operates on ciphertexts using a public server key, while decryption authority resides with the committee. [Inco Lightning] · [Inco trust model] |
| Octra | Octra exposes encrypted state on its own network. Applications use AppliedML. Its HFHE design lets an evaluator compute with public material and return an encrypted result. | Octra describes client-held keys and network execution receipts. That places application deployment and verification in a different setting from an EVM contract settling an external operator's signed batch on Diana. [Octra network] · [Octra docs] |

The Fhish figures above apply to the named local workloads and Diana receipts. Comparing throughput across these systems would require the same types, operation mix, hardware, verification policy and definition of completion.

## Limitations and roadmap

**Generate the network key without a dealer.** One dealer generates the TFHE key before sealing the shares. A fresh disposable rehearsal verified recipient isolation and dealer exit. Its transcript hash was anchored on Diana at height 11,105,359. Older balances still use their original key set. [Rehearsal anchor] A distributed key generation protocol must jointly produce the user encryption key, compatible public evaluation keys and secret shares while preventing any participant from learning the full secret. Key-set identity must follow every ciphertext and attestation through rotation so an old balance can still be opened under its recorded policy. [Ceremony] · [Engine] · [Threat model]

**Prove correct evaluation.** The EVM verifier can establish who signed a batch, when it became final and which bytes it committed. A future verifiable-FHE or zero-knowledge proof would need to bind the ordered program, input commitments, parameter and evaluation-key set, arithmetic semantics and output commitments. Verification should detect a false computation even when no watcher raises a challenge. Input admission already uses a pairing-based proof of knowledge. A lattice-based replacement would give input validity post-quantum soundness. [Settlement] · [Threat model]

**Build a malicious-secure MPC KMS.** Independent operators, a reviewed protocol for partial decryption and a proven bound on repeated releases would strengthen the current committee. Seats `node1` and `node2` must both move to separate administrators before the original host loses its quorum. Refreshing shares, replacing failed parties and recovering historical ciphertexts need explicit protocols. Signing an envelope identifies its sender. Stronger protection requires verifying each contribution and defining how peers proceed when a participant equivocates or stops responding. [Node] · [Shared encoding] · [Testing]

**Make availability and finality measurable.** Watchers need retrievable inputs and the producing evaluator build before the challenge window closes. Recording the evaluator in each batch, independent ciphertext replication, a challenger without scheduling gaps and tests for delayed ancestor disputes would make those assumptions testable. An earlier capacity test missed its single-batch target after the relayer split the workload. The later test adjusted its batch size using mined receipts and reached the near-limit result reported above. Sustained multi-operator throughput remains an open measurement. [Suite record] · [Testing] · [Docker proof]

**Deploy natively.** Fhish Native needs a governance-approved code ID on Diana. RDK publication needs 10,000 test QOR of rollup stake and 1,000 for a sidechain layer. [Governance] · [RDK]

## References

### Protocol implementation and evidence

The repository paths in this edition identify the source or run used for each claim. The Diana deployment manifest pins the build and records each creation receipt. The live run ledger at revision `22d79ae` records its coverage and final chain state. The earlier local and Docker studies each preserve their own deployment and timing counters.

- **Chain and deployment.** Fhish repository overview, Diana manifest, deployment notes and live run. [Repository] · [Manifest] · [Deployment] · [Diana proof] · [Diana ruling]
- **Protocol contracts.** Solidity types and ACL, ordered executor, settlement, quorum, public oracle and recipient registry. [FHE library] · [Executor] · [Settlement] · [Committee] · [Oracle] · [Registry] · [PQC wrapper]
- **Cryptographic implementation.** Pinned engine configuration, TFHE and replicated shares, setup, relayer, watchtower, node and client. [Engine build] · [Engine] · [Ceremony] · [Relayer] · [Watchtower] · [Node] · [Shared encoding] · [Client]
- **Integration and applications.** CosmWasm source, decision gate, confidential payment example, application guides and read-only inspection interface. [Native implementation] · [Decision gate] · [Payment contract] · [Application guides] · [MCP]
- **Experiments.** Test environment and method, core runs, extended application runs, independent replay and suite outcomes. [Testing] · [Local proof] · [Docker proof] · [Bridge run] · [Extended Docker run] · [Replay] · [Suite record]
- **Live operation.** Epoch replay, input admission, liveness, custody and native deployment. [Epoch replay] · [Input admission] · [Latency record] · [Operator handoff] · [Native guide]
- **Security assumptions.** Fhish threat model and documented limitations. The current engine's Boolean equality implementation and its determinism test supersede the older Boolean-dispute qualification. [Threat model] · [Engine] · [Determinism test]

### Cryptography, QoreChain and related protocols

- **Chillotti, Gama, Georgieva and Izabachène.** *TFHE: Fast Fully Homomorphic Encryption over the Torus.* Zama's TFHE-rs documentation describes LWE, programmable bootstrapping and security parameters. [TFHE paper] · [TFHE-rs]
- **National Institute of Standards and Technology.** *Module-Lattice-Based Key-Encapsulation Mechanism Standard* and *Module-Lattice-Based Digital Signature Standard*. NIST also describes the archival threat in *What Is Post-Quantum Cryptography?* [FIPS 203] · [FIPS 204] · [NIST on quantum risk]
- **QoreChain.** EVM precompiles, authorization windows, native hybrid signing and QoreSeal delivery. [Precompiles] · [Windows] · [Native signing] · [QoreSeal]
- **QoreChain.** Native development and cross-VM interoperability, including the caller-identity and authorization rules. [Native development] · [Cross-VM guide] · [Cross-VM reference]
- **Zama.** fhEVM coprocessor architecture and threshold key management documentation. [Zama coprocessor] · [Zama KMS]
- **Fhenix.** CoFHE architecture and the disclosed mainnet launch trust model. [CoFHE architecture] · [CoFHE launch model]
- **Inco.** Lightning architecture and its published TEE trust assumptions. [Inco Lightning] · [Inco trust model]
- **Octra Labs.** Network architecture, HFHE and AppliedML documentation. [Octra network] · [Octra docs]

Copyright (c) 2026 Nivesh Gajengi. MIT license.

[Repository]: ../../README.md
[Manifest]: ../../deployments/diana.json
[Deployment]: ../DEPLOY.md
[Diana proof]: ../proof/diana-e2e.json
[Diana ruling]: https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B
[FHE library]: ../../packages/contracts/src/FHE.sol
[Executor]: ../../packages/contracts/src/FhishExecutor.sol
[Settlement]: ../../packages/contracts/src/FhishSettlement.sol
[Committee]: ../../packages/contracts/src/FhishCommittee.sol
[Oracle]: ../../packages/contracts/src/FhishDecryptionOracle.sol
[Registry]: ../../packages/contracts/src/SealKeyRegistry.sol
[PQC wrapper]: ../../packages/contracts/src/lib/PQC.sol
[Payment contract]: ../../packages/contracts/src/examples/ConfidentialQOR.sol
[Engine build]: ../../packages/engine/Cargo.toml
[Engine]: ../../packages/engine/src/lib.rs
[Ceremony]: ../../packages/node/src/setup.mjs
[Relayer]: ../../packages/node/src/coprocessor.mjs
[Watchtower]: ../../packages/node/src/watchtower.mjs
[Node]: ../../packages/node/src/kms-node.mjs
[Shared encoding]: ../../packages/node/src/shared.mjs
[Client]: ../../packages/node/src/client.mjs
[MCP]: ../../packages/mcp/src/server.mjs
[Native implementation]: ../../cosmos/src/lib.rs
[Decision gate]: ../../cross-vm/evm/src/DecisionGate.sol
[Application guides]: ../use-cases/README.md
[Token guide]: ../use-cases/token.md
[Payroll]: ../use-cases/payroll.md
[Airdrop]: ../use-cases/airdrop.md
[Mandate]: ../use-cases/mandate.md
[Auction]: ../use-cases/auction.md
[Swap]: ../use-cases/swap.md
[Lending]: ../use-cases/lending.md
[Score]: ../use-cases/score.md
[Voting]: ../use-cases/voting.md
[Inheritance]: ../../examples/private-inheritance/src/PrivateInheritance.sol
[Bridge guide]: ../use-cases/bridge.md
[Bridge run]: ../proof/use-cases-local.json
[Extended Docker run]: ../proof/use-cases-docker.json
[Replay]: ../proof/use-cases-replay.json
[Testing]: ../../TESTING.md
[Local proof]: ../proof/local-e2e.json
[Docker proof]: ../proof/docker-e2e.json
[Suite record]: ../proof/use-cases-suites.json
[Threat model]: ../THREAT_MODEL.md
[Determinism test]: ../../packages/node/test/engine-determinism.test.mjs
[NIST on quantum risk]: https://www.nist.gov/cybersecurity-and-privacy/what-post-quantum-cryptography
[FIPS 204]: https://csrc.nist.gov/pubs/fips/204/final
[FIPS 203]: https://csrc.nist.gov/pubs/fips/203/final
[TFHE paper]: https://eprint.iacr.org/2018/421
[TFHE-rs]: https://docs.zama.org/tfhe-rs/get-started/security-and-cryptography
[Precompiles]: https://docs.qorechain.io/developer-guide/evm-precompiles.md
[Windows]: https://docs.qorechain.io/developer-guide/evm-window-reference.md
[Native signing]: https://docs.qorechain.io/qoresign/spec/hybrid-signing-v1.md
[QoreSeal]: https://docs.qorechain.io/developer-tools/qoreseal.md
[Native development]: https://docs.qorechain.io/developer-guide/cosmwasm-development.md
[Cross-VM guide]: https://docs.qorechain.io/developer-guide/cross-vm-interoperability.md
[Cross-VM reference]: https://docs.qorechain.io/developer-guide/cross-vm-reference.md
[Zama coprocessor]: https://docs.zama.org/protocol/protocol/overview/coprocessor.md
[Zama KMS]: https://docs.zama.org/protocol/protocol/overview/kms
[CoFHE architecture]: https://www.fhenix.io/blog/cofhe-architecture
[CoFHE launch model]: https://www.fhenix.io/litepaper/appendix-a
[Inco Lightning]: https://www.inco.org/lightning
[Inco trust model]: https://www.inco.org/terms-of-services
[Octra network]: https://octra.org/
[Octra docs]: https://docs.octra.org/

[Verifier transcript]: ../proof/input-verifier-diana.json
[Accepted payment]: https://explore.qore.network/tx/C7860D4AA87593D6A799AA4E0941529678FCE567C8424A20A2A66FFECB5425E5
[Cross-account rejection]: https://explore.qore.network/tx/CBE55D9F703A2680076B16C54B7365E1C26DED185FD744A1DF8CFAE580EA0367
[Unsigned-input rejection]: https://explore.qore.network/tx/A6EAFAD61976432300917729CF2BD23B0E7D7001781ABE5BE9ED5A515AA9DA4C

[Public replay]: ../proof/public-replay-diana.json
[Epoch replay]: ../proof/watchtower-epochs-diana.json
[Cross-build comparison]: ../proof/watchtower-linux-before-diana.json
[Workstation outputs]: ../proof/watchtower-workstation-diana.json
[Evaluator builds]: ../PERFORMANCE.md
[Challenge watch]: ../proof/challenge-watch-diana.json
[Automated challenger]: ../../packages/node/src/auto-challenge.mjs
[Input admission]: ../../deploy/vps/input-admission.py
[Receipt labels]: ../../deploy/web/payment/diana.mjs
[Compatibility]: ../COMPAT.md
[Hosted worker]: ../../deploy/vps/worker.mjs
[Latency record]: ../../deploy/demo/proof/latency-diana.json
[Film review]: ../film/REVIEW.md
[Ceremony verification]: ../proof/ceremony-verification-diana.json
[Custody audit]: ../proof/operator-users-diana.json
[Operator handoff]: ../OPERATORS.md
[Privacy audit]: ../PRIVACY.md
[Native guide]: ../cosmos/README.md
[Native parity]: ../cosmos/payment.json
[Private validator]: ../cosmos/qore-local.json
[Governance]: ../cosmos/GOVERNANCE.md
[Cross-VM record]: ../../cross-vm/diana.json
[RDK]: ../RDK.md
[Proof journal]: https://fhish-api.201-18-198-162.sslip.io/proof-checks
[Rehearsal anchor]: https://explore.qore.network/tx/AB67090C917D182123CA82BCBAC9469CC00FE0E30661807FCF954D0489B9CFD6
