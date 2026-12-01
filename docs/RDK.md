# Publishing a Fhish batch on Diana

Batch 67 covers FHE operations 832–837 from a new encrypted Alice-to-Bob payment. The coprocessor signed the Fhish batch digest with ML-DSA-87. Diana accepted its EVM transaction at block 11,082,132. Reading its calldata back reproduces the RDK data payload (736 bytes), its SHA-256 commitment and the exact signed Fhish Merkle root. [Payment](https://explore.qore.network/tx/5C68A7231916840649CE7E494EF26E8CB74AFB8728CB899BAD70622A2584CEBA) · [Final EVM batch](https://explore.qore.network/tx/50386F651A12C064AD3B26D896F17990EDD8190478892CBD31C66124FF5D01AD) · [Public inputs and simulation result](proof/rdk-diana.json)

**Diana native publication is BLOCKED.** The `x/rdk` parameter `min_stake_for_rollup` is 10,000,000,000 uqor (10,000 test QOR). The `x/multilayer` parameter `min_sidechain_stake` is 1,000,000,000 uqor (1,000 test QOR). The Fhish coprocessor held 0.877904 QOR at the signed simulation. Diana processed the submitted simulation up to message zero and returned `rollup not found`. There is no native DA or RDK settlement receipt for this batch yet. To create the rollup with an anchorable layer, the operator needs 10,000 test QOR of rollup stake, a further 1,000 for layer registration, an available sidechain slot and transaction fees. The creation burn is 1% of the rollup stake. The fest directs operators to request a larger testnet grant for this step. [Live rollup parameters](https://api-testnet.qore.host/qorechain/rdk/v1/params) · [Layer parameters](https://api-testnet.qore.host/qorechain/multilayer/v1/params) · [Creation rules](https://docs.qorechain.io/rollups/deploying-a-rollup) · [Workshop funding instructions](https://docs.qorechain.io/build-before-qday/workshop-4)

## Exact bytes for batch 67

[Download the 736-byte binary](proof/rdk-67-payload.bin) · [Native message calldata](proof/rdk-67-native-calldata.json) · [Original EVM transaction calldata](proof/rdk-67-evm-calldata.hex) · [Local native module receipt](proof/rdk-67-local-replay.json)

The payload SHA-256 is `cde7335e354a03a679b071d6b9de8cbf309249df57ad63a55e65eeaca2c2f1a4`. The native JSON contains the ordered protobuf values for `MsgPostRollupData` and `MsgSubmitBatch`, including the creator’s ML-DSA-87 anchor signature for Diana, layer `fhish-diana` and native index 0. The publisher compares both encoded messages byte for byte before sending this batch. The outer Cosmos transaction receives its account sequence, fee and signatures at submission.

### Replay on a local native chain

Use the full Linux amd64 Diana v3.2.10 release with its companion libraries. Place `qorechaind` on PATH or set `QORECHAIND` to the executable. From the checkout:

```sh
pnpm --filter @fhish/node install --frozen-lockfile
npm ci --prefix cosmos
node packages/node/src/rdk-export.mjs
scripts/privacy/locked.sh node packages/node/src/rdk-local.mjs
```

The export reads the mined EVM calldata and verifies the saved Diana anchor against the public coprocessor key. The replay starts a fresh single-validator `qorechain-devnet`, registers a disposable local hybrid signer, pays the stake from genesis funds, then posts the identical DA bytes and settles index 0 in one native transaction. Its creator address and anchor signature belong to the local chain. At height 8 the real module accepted all six operations and the readback matched the exact bytes, root and data hash. The script shuts down its node and removes the temporary chain. Linux tools and the node ran locally on the judging workstation. [Official testnet build and checksum](https://download.qore.host/testnet/latest.json)

## What the coprocessor commits

The coprocessor prepares the RDK post and Fhish root from the same ordered leaves before signing `FHISH_BATCH_V1`. On Diana it bounds the operation count using the live native data-post limit. The payload is ABI encoding of the following fields in order. Sequence numbers are contiguous.

| Field | Solidity type |
| --- | --- |
| `FHISH_RDK_DA_V1` padded on the right | `bytes16` |
| EVM chain ID, settlement contract, EVM batch index | `uint256, address, uint256` |
| First and last FHE operation sequences | `uint64, uint64` |
| Fhish results root | `bytes32` |
| Ordered result handles, ordered ciphertext digests | `bytes32[], bytes32[]` |

The ciphertext bytes remain in the Fhish store. Diana's v3.2.8+ posted-data inbox commits to **SHA-256** of the published bytes. The RDK's `postRollupDataMsg` and `postedDataHash` implement this path. Its older `buildDaBlob` helper computes a SHAKE-256 commitment for the separate blob store. An enterprise rollup supports native DA and sequencer-authorized settlement. Creating it with empty `sequencing` lets the batch reference one retained post by SHA-256. A based inbox would instead require its range hash and inbox end. [Implementation](../packages/node/src/rdk-batch.mjs) · [Posted-data and inbox semantics](https://docs.qorechain.io/rollups/rdk-v328)

Fhish still evaluates TFHE and adjudicates fraud on its EVM settlement contract. The native optimistic profiles require `qledger-v1`, whose execution rules cover its own transfers and withdrawals. It cannot replay Fhish TFHE operations. The enterprise profile anchors an already-final Fhish result. Its native anchor uses the creator's registered ML-DSA key over **RDK anchor sign bytes**. The original EVM signature covers Fhish's chain, contract, range, accumulator and results root. The RDK publisher verifies that signature against the locally pinned deployment before it can submit anything.

## Readback and operator commands

From the repository root with workspace dependencies and compiled contract ABIs, run the public proof check. Its two indices are independent. Here 67 is the finalized EVM batch, and 0 is its intended native index on a new rollup.

```sh
node packages/node/src/rdk-diana.mjs 67 0
node --test packages/node/test/rdk-batch.test.mjs
```

The signing modes use the repo's existing Diana coprocessor account and restricted ML-DSA key file. Install the native transport with `npm ci --prefix cosmos`. The normal readback needs neither signer. The only operator for this configuration is `qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk`.

| Command suffix | Effect |
| --- | --- |
| `--simulate` | Hybrid-signs the actual post and settlement messages and asks Diana to simulate them. |
| `--create` | Creates `fhish-diana` with the enterprise profile and the live minimum stake. This spends test QOR and applies the creation burn. |
| `--publish` | Checks EVM finality and the native index. Hybrid-signs and submits the DA post and settlement batch in one native transaction, then reads the stored root, data hash and operation count and checks the exact DA bytes in that block’s committed transaction. A retry at the same index accepts an identical committed batch and refuses a conflicting one. |

The RDK transaction client's `postRollupData` and `submitBatch` methods broadcast separately. Fhish uses their RDK message builders and registry together in its existing `EthNativeSigner` transport. This preserves the coprocessor’s registered eth_secp256k1 identity and makes the data post and settlement atomic.

Use the same batch and native index when retrying. The coprocessor's EVM posting loop proceeds independently of native funding. [Diana publisher](../packages/node/src/rdk-diana.mjs)
