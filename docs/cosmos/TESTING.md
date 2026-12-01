# Verify Fhish Native

The Rust tests use a real compact TFHE input and a freshly generated FIPS 204 key. The parity test submits one serialized encrypted payment to the Solidity token on the local EthereumJS chain and to the Rust token through the cw-multi-test router. It obtains both resulting balances by combining two members' decryption shares. A separate test boots the QoreChain release and exercises the CometBFT subscription, chain signature checks, metered Wasm and bank module.

## Recorded payment

| Decrypted balance after the 1.5 QOR payment | Cosmos, cw-multi-test | Solidity, EthereumJS VM |
| --- | ---: | ---: |
| Alice | 3,500,000 | 3,500,000 |
| Bob | 1,500,000 | 1,500,000 |

Both sides received the same compact ciphertext. Its SHA-256 was `f7ed6e441786f954820698171f1a263b82042faca2bc8be8ea047626cf5804d0`. Cosmos rejected an altered batch signature and a replay. The over-balance transfer moved zero, and the two-member withdrawal paid 1,000,000 units. The two Rust integration tests passed, covering operand ACL and type enforcement, owner-bound input authentication and single use. [Payment evidence](payment.json)

**The deployer submitted the tested release in Diana proposal 62.** Diana rejected it with zero voting power cast. [Submission and final outcome](GOVERNANCE.md) The proposal embeds the same Wasm release that these instructions use. [Governance proposal and chain parameters](DEPLOY.md)

## Cosmos dashboard

Open `/#/cosmos` from the console or the **One protocol, two VMs** landing card. The browser reads Diana’s public REST and CometBFT endpoints. The three-runtime payment comparison reads the immutable private-run records linked in the ledger.

Chrome verified receipt 84, both public-key fingerprints for all ten Fhish accounts, transaction pagination and switching signers. Disconnecting the Diana REST endpoint produced an unavailable state. Refreshing after reconnection restored the receipt. At both 375 and 1440 CSS pixels, the ledger fit the viewport and every visible link, button and selector measured at least 44 × 44 pixels. The screenshots show proposal 62 during voting.

| View | 375 px | 1440 px |
| --- | --- | --- |
| Cosmos ledger | [Mobile ledger](shots/cosmos-375.jpg) | [Desktop ledger](shots/cosmos-1440.jpg) |
| Landing card | [Mobile card](shots/two-vms-375.jpg) | [Desktop card](shots/two-vms-1440.jpg) |

## Private QoreChain validator

The official v3.2.10 final-r2 Linux release produced blocks on a fresh `qorechain-devnet` genesis. It accepted all 13 transactions, including the upload of the committed Wasm. The CometBFT subscription observed three token transactions. The payment batch settled handles 4 through 10. The test fetched that transaction from the block, decoded the 64-byte classical signature and verified the 4,627-byte ML-DSA-87 v2 signature against the broadcaster's registered key. The test committee decrypted the same balances from the commitments on the validator. After the withdrawal the bank reserve held 4,000,000 uqor. [Transaction hashes, heights and receipts](qore-local.json)

| Operation | SDK gas used by the full transaction |
| --- | ---: |
| Upload the release | 14,545,545 |
| Wrap 5 QOR | 779,688 |
| Settle the three wrap results | 1,352,957 |
| Request the encrypted payment | 1,492,769 |
| Settle the seven payment results | 1,391,915 |
| Request the withdrawal | 1,463,484 |
| Settle the withdrawal batch | 1,372,659 |
| First committee vote | 1,379,821 |
| Second committee vote and bank payout | 1,450,754 |

The gas figures include the hybrid transaction envelope, contract execution and state access. The local network enabled calibrated Wasm gas and congestion pricing. Simulate against the target chain when setting the fee. [QoreChain gas register](https://github.com/qorechain/qorechain-core/blob/main/app/wasm_gas_register.go)

### Cost of in-contract verification

The upstream wasmvm v2.3.5 meter ran the release against three instantiated contract roles with real TFHE commitments and fresh ML-DSA keys. It measured **2,871,527,707 internal Wasm gas** for the successful three-result settlement and **2,854,640,849** for the same batch with a corrupted signature. These figures include parsing and settlement logic and exclude external host gas. At the uncongested conversion of 5,000 VM gas per SDK gas, the successful internal execution contributes approximately 574,306 SDK gas. Fresh signatures can change the instruction count slightly.

The native PQC module authenticates the transaction sender. Its published interfaces expose no detached verification method that a contract can call to authenticate a separate coprocessor or committee member. In-contract verification therefore preserves those independent identities and fits the measured transaction budget. [PQC module interfaces](https://github.com/qorechain/qorechain-core/tree/main/proto/qorechain/pqc/v1)

## Reproduce

Install the workspace dependencies and prepare the existing local Fhish TFHE keys, committee shares, engine binary and Foundry contract artifacts. The existing local setup writes private material under `.data/local`. Keep that directory outside version control. [Engine and local setup](../../TESTING.md)

Run from the repository root. `FHISH_ENGINE` points to an executable built from `packages/engine`. The Solidity test uses existing artifacts from `packages/contracts/out`. The Rust test also accepts `FHISH_TFHE_KEYS` to locate the TFHE keys. Use a dedicated build directory. On the shared SSD, run heavy commands under the shared heavy lock and local chain runs under the chain lock as well.

```sh
export CARGO_TARGET_DIR="/Volumes/Extreme SSD/Projects/grokbot/.cargo-targets/fhish-cosmos"
export CARGO_BUILD_JOBS=2
export RAYON_NUM_THREADS=2
npm ci --prefix cosmos
cargo test --manifest-path cosmos/Cargo.toml --locked --tests
cargo build --manifest-path cosmos/Cargo.toml --locked --example multitest
node --test cosmos/scripts/payment.test.mjs
```

For the validator run, use an official Linux QoreChain release bundle, verify its SHA-256 against the network manifest, and make its shared libraries available to the binary. The test uses a fresh private genesis, a new validator, and a funded test account. It enables ordinary code storage in that private network's default genesis. A normal Diana deployment still requires governance. The test owns RPC port 27657 and REST port 14317, and also needs the release's default ancillary ports to be free. [Release manifest](https://download.qore.host/testnet/latest.json)

```sh
export QORECHAIND=/absolute/path/to/qorechaind
export LD_LIBRARY_PATH=/absolute/path/to/release/lib
node cosmos/scripts/qore-e2e.mjs
```

To reproduce the standalone Wasm measurement, run `bash cosmos/scripts/meter/run.sh` with Go, a C compiler and the same Fhish engine and keys. It runs the contract inside the upstream VM's in-memory host. Every cross-contract smart query executes the release Wasm. The script removes its temporary VM checkout and fixture on exit.

Both tests accept `FHISH_NATIVE_LIST`, the path to the same compact input hex file encoding 1,500,000 under the local network's public key. Generate it once to compare the input hash across all three runtimes. With the variable unset, each test encrypts the amount itself.

```sh
"$FHISH_ENGINE" encrypt --keys .data/local/keys/tfhe --ty 5 --value 1500000 > payment.hex
export FHISH_NATIVE_LIST="$PWD/payment.hex"
```

The release build uses Rust 1.94.0, target `wasm32-unknown-unknown` and Binaryen 130. `build-wasm.sh` compiles the contract once and writes its optimized bytes and checksum under `cosmos/artifacts`. The same bytes are embedded in the proposal.

```sh
bash cosmos/scripts/build-wasm.sh
(cd cosmos/artifacts && shasum -a 256 -c checksums.txt)
```
