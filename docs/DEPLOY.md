# Deploying Fhish

## Local (no money, one command)

```bash
FHISH_ENABLE_DRILL=1 scripts/docker-up.sh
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

The deployer received 100 test QOR. The nine role transfers below committed together at block 11,050,314. Check the receipt before funding an existing deployment again. [Funding transaction](https://explore.qore.network/tx/FDEE3DA64534BA644886ED3DCDEBF6A7617AC0EBA4EE9B30F92A92272DC5F620) · [Run evidence](proof/diana-e2e.json)

### Fund these addresses (generated Nov 30; keys in `.env`, gitignored, mode 600, never printed)

| Role | qor1 address | Same account on the EVM lane | QOR |
|---|---|---|---|
| deployer | `qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz` | `0x3Bbd1B4B1E0A867893B01720718Ac02cd65C1eFE` | 5 |
| coprocessor | `qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk` | `0xE4684B2B81e73C4505f0375F10b6a514E9FDf699` | 3 |
| node0 | `qor1y3jcac6jzdcegkc3hrh63ey7rkduf9ek036umd` | `0x24658EE3521371945B11B8eFa8e49e1D9bC49736` | 1 |
| node1 | `qor192ss3eg6s5xc65wqqt2l3l6fsraekd7pqxlefy` | `0x2Aa108e51a850D8d51C002d5f8FF4980fB9b37C1` | 1 |
| node2 | `qor13zmefkhmkmuhk5ysxp0m6u0vqc5h5yd0u5k2e5` | `0x88b794Dafbb6F97b5090305fbD71EC06297a11aF` | 1 |
| user_alice | `qor1t7a60uyzneu2x8clu62jgn0wl7ulq9vmlngcpy` | `0x5fbBA7f0829E78a31F1fE695244dEeffb9f0159B` | 3 |
| user_bob | `qor1zfg5fjwzycx8d5jc9defe397d3ytf9qgeqy7v7` | `0x125144C9C2260C76D2582b729cC4be6c48B49408` | 3 |
| watcher | `qor15z4adul2f2lg87qq9gshh0p7wenxd78f527lzz` | `0xA0Abd6f3Ea4ABE83F8002A217bbC3E766666f8e9` | 1 |
| agent | `qor16ev75warzzrr5g7f0vm0tf4fxpjc56ra8urdyn` | `0xd659ea3ba310863A23c97B36F5A6a930658a687D` | 1 |
| lender | `qor1z2ntg76f9xv2cwsk2muv9e762dfgsg0zh04wwt` | `0x12A6B47B492998Ac3A1656F8c2E7da53528821E2` | 1 |
| **Total** | | | **20** |

The deployer column shows its working allowance. The other nine rows total 15 QOR. Diana requires the deployer to register its ML-DSA-87 key before a hybrid-signed native bank send. The first registration uses the eth_secp256k1 signature and an ML-DSA-87 proof of possession. Subsequent bank sends, KEM registrations and window openings use both transaction signatures.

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
