# Deploying Fhish

## Local (no money, one command)

```bash
scripts/docker-up.sh
```

This builds the relayer image (the tfhe-rs engine and the Node services), starts a local EVM devchain that carries
QoreChain's two PQC precompiles, runs the key ceremony, deploys the contracts and starts the coprocessor and the
three decryption nodes. Then:

```bash
FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs
```

```bash
pnpm --filter @fhish/dashboard build && pnpm --filter @fhish/dashboard preview
```

The dashboard is then at http://localhost:5190. Stop everything with `scripts/docker-up.sh down`.

## qorechain-diana (testnet)

**Status: BLOCKED on test QOR.** The faucet (dashboard.qorechain.io, 100 QOR/day) needs Nick's sign-in. Nothing
else is missing: the contracts, the relayer and the scripts are the ones the local run uses.

### What it costs

| Item | QOR | Notes |
|---|---|---|
| Deploy 8 contracts | ≈ 7.1 M gas | Measured on the devchain (see TESTING.md). At diana's 100 wei floor price that is a fraction of a QOR; the window's `max_value` counts the maximum fee per transaction, so open it with a generous cap |
| Coprocessor bond | 1 QOR | `postBond`, slashed on a proven fraud |
| Challenge bond (watchtower) | 0.5 QOR | Only if it challenges |
| Gas per batch / per decryption | ≈ 0.4–0.6 M / ≈ 0.7 M gas | One ML-DSA-87 check per batch, two per decryption |
| Each EVM account | ≈ 0.1 QOR | To register its ML-DSA-87 key and open EVM windows (native, hybrid-signed transactions) |

### Steps

1. **Accounts.** `node packages/node/src/setup.mjs --network diana` creates the TFHE keys, the committee and
   coprocessor ML-DSA-87 keys, and fresh EVM accounts in `.env` (gitignored). It prints only addresses.
2. **Fund** the deployer, coprocessor, the three nodes and the demo users from the faucet. Each EVM address is also
   a `qor1…` address (one key, two encodings).
3. **Register an ML-DSA-87 key for every EVM account and open an EVM window.** On QoreChain every EVM sender needs both:
   ```bash
   qorechaind keys import-hex deployer <hex> --key-type eth_secp256k1
   qorechaind tx pqc gen-key deployer-mldsa
   qorechaind tx pqc register-key-v2 dilithium5 <public_key_hex> hybrid --pqc-key deployer-mldsa --from deployer --chain-id qorechain-diana --node https://rpc-testnet.qore.host:443 --gas auto --gas-adjustment 1.3 --gas-prices 0.2uqor
   qorechaind tx pqc open-evm-window 3000 20 10qor --from deployer --chain-id qorechain-diana --node https://rpc-testnet.qore.host:443 --gas 400000 --fees 80000uqor --generate-only > window.json
   qorechaind tx pqc cosign window.json --from deployer --pqc-key deployer-mldsa --chain-id qorechain-diana --node https://rpc-testnet.qore.host:443
   ```
   The release `qorechaind` binary is needed (`gen-key` and `cosign` are not in a community build).
4. **Deploy with an unscoped window.** A window with `--allowed-targets` or `--native-only` refuses contract creation.
   ```bash
   FHISH_RPC=https://evm-testnet.qore.host node packages/node/src/deploy.mjs --network diana
   ```
5. **Scope later windows.** The coprocessor's window can list only the settlement contract; each node's only the
   oracle and settlement; users' only the token, Mandate and Score.
6. **Run the relayer** against diana (no devchain service needed):
   ```bash
   FHISH_NETWORK=diana FHISH_RPC=https://evm-testnet.qore.host docker compose up -d coprocessor node0 node1 node2
   ```
7. **Seal keys on diana.** `SealKeyRegistry` is deployed with `requireChainPqcKey = true`, so the ML-DSA-87 key that
   binds a user's QoreSeal key must be the account's registered key (pqcKeyStatus, with proof of possession). The
   user signs the binding with that key, for example with the qorechain-pqc library and the key file from step 3.

## What was checked live already

- `pqcVerify` on qorechain-diana accepts the exact ML-DSA-87 signatures Fhish produces and rejects a tampered
  message (`FHISH_LIVE=1 node --test packages/devchain/test/*.test.mjs`, an `eth_call`: no funds needed).
- PUSH0, TLOAD and MCOPY execute on diana (the contracts target Cancun); BLOBBASEFEE crashes the node's RPC, and
  nothing in Fhish uses it.
