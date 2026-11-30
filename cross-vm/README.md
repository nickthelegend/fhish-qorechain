# Release a Native payout after a private credit check

A sponsor locks one uqor in a CosmWasm grant. The EVM gate reads a specific application's settled approval from the Fhish score contract. Anyone can call the gate after approval. The Native contract checks the caller and pays its fixed recipient once. A bridge error rolls back the EVM release flag. The score and its input features stay encrypted.

Diana uses EVM chain ID 9800. The gate calls executeCrossVMCall on 0x0000000000000000000000000000000000000901 with lane 1 and the UTF-8 JSON release message. The Native sender is the qor1 representation of the gate. A separate record method exercises the same approval check against Diana's already approved receipt contract. It provides an independently queryable receipt while the custom payout awaits governance. Lane 2 accepts allowlisted SVM programs under its own window rules. Mainnet currently has the bridge disabled. [Cross-VM reference](https://docs.qorechain.io/developer-guide/cross-vm-reference.md) · [SVM guide](https://docs.qorechain.io/developer-guide/svm-development.md) · [FAQ](https://docs.qorechain.io/appendix/faq.md)

## Build and test

```sh
(cd native && cargo test --locked)
(cd native && RUSTFLAGS="-C target-cpu=mvp -C target-feature=-reference-types,-multivalue,-bulk-memory" cargo build --locked --lib --release --target wasm32-unknown-unknown)
mkdir -p artifacts
wasm-opt -Oz --enable-bulk-memory --llvm-memory-copy-fill-lowering --strip-debug native/target/wasm32-unknown-unknown/release/fhish_conditional_payout.wasm -o artifacts/fhish_conditional_payout.wasm
(cd evm && npm install && forge test)
python3 proposal.py
```

Before npm publication, install the packed @fhish/solidity and @fhish/sdk tarballs in the EVM project. The last command predicts the immutable Native address from the compiled code, governance module account and salt. Deploy DecisionGate with the verified model address, oracle request ID, applicant EVM address and that predicted Native address. For a fixed grant the sponsor must establish eligibility of the underlying application data independently. This example's encrypted features are self-reported. Use verified credentials for a production grant.

## Governance and release

Generate the proposal with the deployed gate and recipient. The generator reads the latest code ID and live bridge parameters, and includes the gzip-compressed Wasm bytes. A single vote opens the upload breaker for governance, stores code, closes the breaker, instantiates without an admin, and appends the address and its code pin. Regenerate and review immediately before submission because competing code uploads and parameter updates can change the result. The ordinary proposal deposit is 10 test QOR. [Governance guide](https://docs.qorechain.io/developer-guide/governance-proposals-contracts.md)

```sh
python3 proposal.py --gate "$EVM_GATE" --recipient "$QOR_RECIPIENT" > proposal.json
qorechaind tx gov submit-proposal proposal.json --from "$PROPOSER" --chain-id qorechain-diana
```

After passage, send the Native contract `{"fund":{}}` with exactly 1uqor. Open an EVM authorization window listing the gate and 0x0901. Call release(), then query the Native contract with `{"grant":{}}` and check the recipient's bank balance. Voting, funding and release are separate operations. The gate has no upgrade or recipient-changing function.
