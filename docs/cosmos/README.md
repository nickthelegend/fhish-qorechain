# Fhish Native

Alice can pay Bob in wrapped QOR while keeping the transfer amount and their running balances encrypted. The public chain records who called the token, who receives a payment, and how many units enter or leave the reserve. One encrypted unit represents one unit of the configured bank denomination. On Diana, one million `uqor` equals one QOR.

## One protocol, two VMs

A sender can encrypt a payment once under a Fhish TFHE public key. A Solidity token and a CosmWasm token using that key set can both process the ciphertext. Their contracts record typed operations. The EVM and Cosmos adapters feed those operations to the same tfhe-rs coprocessor with the same server key. Each settlement contract checks ML-DSA-87 batches signed by the configured coprocessor. The signed bytes bind the batch to its own VM and deployment. [EVM coprocessor](../../packages/node/src/coprocessor.mjs) · [Cosmos adapter](../../packages/node/src/cosmos.mjs) · [Native signing format](../../cosmos/src/signing.rs)

In the recorded comparison, Alice wrapped 5 QOR and sent Bob an encrypted 1.5 QOR. The local EVM, cw-multi-test and private QoreChain validator used the same compact input and key set. Two members opened balances of **3.5 QOR for Alice** and **1.5 QOR for Bob** in each run. On public Diana, receipt 84 separately shows an EVM decision reaching a native receipt book. Explore the live registries, hybrid transactions and proposal in the Cosmos tab. [Payment comparison](payment.json) · [Private validator](qore-local.json) · [Diana receipt 84](https://api-testnet.qore.host/cosmwasm/wasm/v1/contract/qor1xjayq5ev55tkzpml9klxwyshr7gdrha0nurha9jhm0f0gdckksgs3gltw8/smart/eyJyZWNlaXB0Ijp7ImlkIjo4NH19)

## Follow a payment

1. Alice attaches native coins to `{"wrap":{}}`. The token checks the denomination, increases its reserve and credits her encrypted balance. Deposits and aggregate outstanding claims must fit in a `u64`.
2. Alice encrypts a 64-bit amount locally with the existing Fhish compact public key. The coprocessor expands the compact list, stores the ciphertext under its SHA3-256 digest, and signs an input attestation for Alice and this token. Alice sends `transfer` with Bob's address and the attestation.
3. The token records `le(want, balance)` and `select(fits, want, zero)`, then debits Alice and credits Bob. An unaffordable payment moves an encrypted zero. A self-transfer reads the sender's updated balance before crediting it.
4. The Cosmos adapter subscribes to CometBFT transaction events. It reads the token's operation journal, evaluates it with the same tfhe-rs 1.8.2 binary and server key used on EVM, and submits an ordered, ML-DSA-87-signed batch through a hybrid-signed Cosmos transaction.
5. For an unwrap, the token burns the amount it can pay and asks the oracle to reveal that burn output. Two committee members each compute and exchange partial decryptions, check their replicated share, reconstruct the amount and sign it. The second matching vote triggers an atomic bank payout to the recorded withdrawer. A failed callback rolls back the deciding vote.

## Contract interfaces

One Wasm upload supplies three instances. Instantiate settlement first, then the oracle, then the token. Each instance has a fixed role. Use `--no-admin` for immutable deployments.

| Instance | Execute | Query |
| --- | --- | --- |
| Token | `wrap`, `transfer`, `unwrap`, `allow`, oracle callback `payout` | `balance`, `allowed`, `head`, `operation`, `withdrawal`, `token_config` |
| Settlement | `post_batch` | `settled`, `result`, `settlement_config` |
| Oracle | `request`, `vote` | `receipt`, `oracle_config` |

Balances are handles. A new account returns JSON `null` until it receives a balance handle. A handle identifies the chain, source contract and 64-bit operation sequence together. The handle number alone is meaningful only inside its source contract. `Uint64` values travel as decimal strings, digests as 64 lowercase hex digits, and ML-DSA public keys and signatures as base64.

Applications can depend on the Rust crate with the `library` feature and use `Fhe` with their own contract address as actor. `Euint64` and `Ebool` record their result types. Operand access checks also run after deserialization. The producing actor receives access and can grant it with `allow`. Each request emits a `wasm-fhish.op` event with `seq` and a JSON `op`. Application code must verify an external input before passing its digest to `imported`. [Rust API](../../cosmos/src/fhe.rs)

## Operating the coprocessor

Install the Node dependencies with `pnpm install --frozen-lockfile` at the repository root and `npm ci --prefix cosmos`. Set `FHISH_ENGINE` to the existing `fhish-engine` binary. The adapter accepts a JSON config file with these fields.

| Field | Value |
| --- | --- |
| `chainId`, `rpc`, `rest` | Chain ID, CometBFT HTTP RPC and Cosmos REST base URLs |
| `source`, `settlement` | Instantiated token and settlement addresses |
| `keys`, `store` | TFHE directory containing the server key and key-set metadata, and durable native ciphertext directory |
| `attestationSeed` | Path to the coprocessor's private ML-DSA-87 seed file |
| `classicalKeyFile`, `pqcSeedFile` | Paths to the funded broadcaster's eth_secp256k1 key and its registered ML-DSA-87 seed |

Specify absolute paths and restrict private signing files to their owner. The two signing roles can use separate keys. The attestation key must match settlement configuration. The broadcaster pays for transactions and must have registered its PQC key on the chain. [QoreChain account and signing guide](https://docs.qorechain.io/sdk/concepts/accounts-pqc.md)

```sh
node packages/node/src/cosmos.mjs native-config.json
node packages/node/src/cosmos.mjs native-config.json attest "$OWNER" < compact-list.hex > input.json
```

The second command accepts a serialized compact TFHE list in hex. The returned `input.json` contains the digest and signature for `transfer` or `unwrap`. The evaluator and attestation process need access to the same ciphertexts. Retain or back up the store. Input digests on-chain cannot recover a lost upload. A restarted subscriber reads the last accepted sequence from settlement and retrieves missed operations from the token.

Run each committee member with its own share file and signing key. The `withdrawalMember` API accepts a chain client, the trusted deployment, that member's engine and signing identity. Its `partial(handle)` and `vote(handle, peerPartial)` methods recheck the pending withdrawal and settled digest. Wire peer callbacks over the operators' authenticated transport. Submit the resulting vote with the hybrid transaction client. [Committee implementation](../../cosmos/committee.mjs)

## What the signatures establish

A batch signature binds the chain, settlement instance, source, TFHE key set, first sequence and every ordered ciphertext digest. Settlement verifies up to 32 contiguous results against the source's recorded head and permits one commitment per handle. Input signatures bind the owner. Oracle votes additionally bind the oracle instance, withdrawal handle, settled digest and plaintext. The signer hashes length-prefixed fields with SHA-256 and uses pure ML-DSA-87 with an empty FIPS 204 context. [Signing format](../../cosmos/src/signing.rs)

The native settlement trusts its configured coprocessor to compute correctly. The signature authenticates the result and its provenance. An incorrect result signed by that key can corrupt accounting. The EVM deployment has a separate dispute and bond mechanism. Native threshold privacy relies on the same trusted dealer and share assumptions as the TFHE engine. Two workers can decrypt together. One operator runs all three Diana workers. Independent custody is planned. Native public withdrawals disclose the amount once a member votes. The local balance assertions use the test operators' shares. [Engine and threshold scheme](../../packages/engine/src/lib.rs)

QoreChain's published PQC module exposes account keys, key management and transaction authorization. Its query and transaction definitions do not expose a general contract-callable verifier for detached messages. Fhish therefore verifies these signatures inside Wasm with `fips204`. The chain verifies the separate hybrid transaction envelope. [Query definitions](https://github.com/qorechain/qorechain-core/blob/main/proto/qorechain/pqc/v1/query.proto) · [Transaction definitions](https://github.com/qorechain/qorechain-core/blob/main/proto/qorechain/pqc/v1/tx.proto)

The separate EVM-to-Native bridge example uses an approved EVM score to release a CosmWasm grant. Fhish Native evaluates the encrypted payment directly from Cosmos events. [Bridge example](../../cross-vm/README.md) · [Deployment and governance](DEPLOY.md) · [Local verification](TESTING.md)

## Verification and deployment

The same encrypted 1.5 QOR payment left Alice with 3.5 QOR and Bob with 1.5 QOR on the local Solidity token, the cw-multi-test token and a private QoreChain v3.2.10 validator. The validator charged 1,391,915 SDK gas to settle the payment's seven results in a hybrid-signed transaction. The Cosmos oracle released a separate 1 QOR withdrawal after its second matching vote. [Payment comparison](payment.json) · [Validator receipts](qore-local.json) · [Gas measurements](TESTING.md#cost-of-in-contract-verification)

**Diana rejected proposal 62 with zero voting power cast.** The finalization block returned the deposit. The native Diana payment still needs an approved code ID. [Final outcome and refund](GOVERNANCE.md#final-outcome) The chain has disabled ordinary code uploads and the code inventory contained no matching Wasm checksum at the recorded height. The deployment guide includes the exact proposal, its embedded release bytes, and the commands to instantiate all three roles once the code ID exists. [Diana proposal](DEPLOY.md)
