# Verify Fhish Native

The Rust tests use a real compact TFHE input and a freshly generated FIPS 204 key. The parity test submits one serialized encrypted payment to the Solidity token on the local EthereumJS chain and to the Rust token through the cw-multi-test router. It obtains both resulting balances by combining two members' decryption shares. A separate test boots the QoreChain release and exercises the CometBFT subscription, chain signature checks, metered Wasm and bank module.

## Recorded payment

| Decrypted balance after the 1.5 QOR payment | Cosmos, cw-multi-test | Solidity, EthereumJS VM |
| --- | ---: | ---: |
| Alice | 3,500,000 | 3,500,000 |
| Bob | 1,500,000 | 1,500,000 |

Both sides received the same compact ciphertext. Its SHA-256 was `9144a3071ce0da04e7c9b080e80481382b8dae0106c8b1ea2676e202fd98e7c6`. Cosmos rejected an altered batch signature and a replay. The over-balance transfer moved zero, and the two-member withdrawal paid 1,000,000 units. The two Rust integration tests passed, covering operand ACL and type enforcement, owner-bound input authentication and single use. [Payment evidence](payment.json)

**Diana code upload is BLOCKED pending governance.** The proposal embeds the same Wasm release that these instructions use. [Governance proposal and chain parameters](DEPLOY.md)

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
