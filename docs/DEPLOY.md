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

### Sponsored demo refill on the VPS

From December 2 through 15, 2026 UTC, the `refill` service keeps three unclaimed sponsored Pay accounts ready. It checks the same SQLite pool as `sessions` every 30 seconds while idle and checks again immediately after preparing each account. Unclaimed accounts carry over. After December 15 the worker can finish an interrupted reservation.

| Pay refill policy | Diana testnet limit |
|---|---|
| Ready pool target | 3 prepared, unleased accounts |
| New accounts | 12 per UTC day, including earlier reservations that day |
| Native grant per account | Up to 0.315 QOR, including the 0.01 QOR wrapped for Pay |
| Bank fee allowance per refill | Up to 0.040 QOR |
| Refill wallet reserve | 2 QOR after the grant and fee allowance. A full refill therefore requires at least 2.355 QOR before funding. |
| Pay session leases | 3 per IP per rolling hour and 12 globally per UTC day |

Each new account registers its hybrid signing key, opens its scoped window and wraps the Pay balance before it becomes ready. The session service returns residual funds to the coprocessor after payment. The deployer funded the dedicated wallet at Diana block 11,103,235 and added 12 test QOR on December 2. The December 1 preview grant used the earlier amounts of 0.375 QOR for the account and 0.100 QOR for the coprocessor. [Initial funding](https://explore.qore.network/tx/287AED86155713CDC2585B26F15A04F2E410D191A8115B2EBACE74FF4418A972) · [Preview grant](https://explore.qore.network/tx/66A3988658E89707FCBC69BE4C2867EE2CDFDD0D094C04321D519BFCA0FB3085) · [December 2 funding](proof/judging-funding.json)

**Activate once from the project checkout on the deployer’s Mac.** The command requires the existing demo SQLite pool, the installed `fhish-diana:local` image and the existing trusted Traefik addresses. It stages the release over pinned SSH and generates both refill signing secrets on the VPS. Their AES-256-GCM envelope is stored in the demo project’s `.env` (0600). The separate wrapping key is mounted read-only into the refill container (0400). Only the public wallet address returns to the signing workstation.

```sh
scripts/privacy/locked.sh deploy/demo/activate-refill.sh
```

The deployer checks its indexed bank transfers, signs the bootstrap transfer locally and records its signed bytes before broadcast. Once activated, the VPS signs its own refills.

**Update the existing worker.** Stage the tested `budget.mjs`, `chain.mjs` and `refill.mjs` from `deploy/demo/` over the pinned SSH connection. Verify their checksums and move them into `/opt/hk/fhish/demo/code/` with mode 0644. From `/opt/hk/fhish/demo` run `docker compose restart refill`. The existing image reads the updated files from its bind mount.

**Check the pool without claiming an account.** Read `GET /health` on the demo service. The top-level `ready` counts prepared, unleased Pay accounts. The `paySessions` object reports `utcDay`, `issuedToday`, `dailyCap` (12) and `perIpPerHour` (3). The `refill` object contains `policy`, `targetReady`, `dailyCap`, `reserveUqor`, `utcDay`, `usedToday`, the last confirmed refill and the latest wallet balance in micro-QOR. `usedToday` counts each reservation once per day, including an earlier reservation completed that day. With a shortfall, `daily_cap` means all 12 places are used. `low_reserve` means funding has paused to protect the 2 QOR floor. A heartbeat older than 30 minutes reports `stale`, and a worker error includes its failing stage. When the pool is healthy, run `node deploy/demo/verify-refill.mjs` from the repository root to check the most recent transfer against Diana. [Demo service health](https://fhish-demo.201-18-198-162.sslip.io/health) · [Gateway status](https://fhish-api.201-18-198-162.sslip.io/status)

**Recover an interrupted run** by preserving the Mac’s `.data/demo-funding/refill-bootstrap.sqlite` and the VPS’s `demo/.env`, `demo/refill-secrets/`, `demo/refill-state/` and `demo/state/`. Re-run the same activation command for a deployment interruption. For a worker restart use `docker compose restart refill` from `/opt/hk/fhish/demo`. The worker reconciles the recorded signed bytes with Diana and resumes account preparation. If an existing funding memo is found without the original bootstrap journal, recover that journal before retrying.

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

### What the live run used

The initial bank transaction sent 15 QOR to the nine roles. The deployer later sent Alice another 12 QOR for application creation, fees and the Pay, Mandate and dispute transactions. It sent the coprocessor another 3 QOR for batch fees and the replacement bond. A second application-fee transfer sent 7 QOR to Alice, 4 to Bob and 3 to the agent. Every transfer is itemized in the proof. [Native transaction ledger](proof/diana-e2e.json)

| Item | Live configuration |
|---|---|
| Accounts | Ten eth_secp256k1 keys from the existing private environment file. One native and one EVM encoding per account. |
| Native signatures | First registration used the account's classical key and a separate ML-DSA-87 proof of possession. Subsequent native messages used v2 hybrid signatures. The receipt must contain a successful hybrid verification event. |
| Contracts | Eight core instances and fourteen application instances, including four configurations of FhishToken. The manifest includes the creation hash on each lane and the Keccak-256 hash of runtime code. |
| EVM fees | During deployment the RPC quoted 112.5 gwei against a 100 gwei base fee. Read the current fee before signing. Gas estimates plus a margin kept the reserved window value bounded. |
| Bonds and finality | 1 QOR coprocessor bond, 0.5 QOR challenge bond, 60 Diana blocks before an unchallenged batch becomes final. |

### Reproducing the Diana sequence

1. **Recover the project accounts and ceremony.** Reuse the gitignored environment and the existing Diana key directory. Confirm all ten derived addresses against the table. A fresh installation needs its own key ceremony and creates a different deployment.
2. **Register the deployer, then fund the other accounts.** Read its native account number and sequence. Submit `/qorechain.pqc.v1.MsgRegisterPQCKeyV2` with algorithm 1, key type `hybrid`, its compressed eth_secp256k1 public key and the ML-DSA proof. Query `/qorechain/pqc/v1/account/{address}` and compare the registered public key and possession flag. The registered deployer can now send the nine native `MsgSend` messages in one hybrid transaction. Repeat registration for the nine funded accounts. [Hybrid signing specification](https://docs.qorechain.io/qoresign/spec/hybrid-signing-v1.md)
3. **Publish each recipient key.** Send a hybrid-signed `MsgRegisterKEMKey` with algorithm 2 and the 1,568-byte ML-KEM-1024 public key. Read `/qorechain/pqc/v1/kem/{address}` and compare the complete public key. Fhish also requires a signature binding this ML-KEM key and its X25519 companion to the application's SealKeyRegistry for users receiving decryptions. [QoreSeal guide](https://docs.qorechain.io/developer-tools/qoreseal.md)
4. **Create contracts during unscoped windows.** Open a bounded, hybrid-signed `MsgOpenEVMWindow` for the deployer and for Alice, who owns the application instances. Read the EVM nonce after opening each window. Follow the constructor dependencies in the manifest. Check receipt status, contract address and nonempty runtime code after each creation. Set the auction and poll deadlines against a live height with enough time to enter. [Manifest](../deployments/diana.json) · [Window reference](https://docs.qorechain.io/developer-guide/evm-window-reference.md)
5. **Replace creation windows with target lists.** After the final deployment, open each role's scoped window and read back its allowed targets. The coprocessor and watcher use settlement. The nodes use settlement and the oracle. Product users need their application addresses, the oracle and the seal registry. Each list is limited to 16 addresses. Alice used a separate one-call window to bind the bridge converter. See the proof for each exact list, cap, block limit and opening transaction. [Window replacement rules](https://docs.qorechain.io/appendix/faq.md)
6. **Run the four services against Diana.** This run used the existing native Fhish engine because another process held the heavy lock. The entry points were `startCoprocessor` and `startNode`, with `network: "diana"`, their matching funded signers and the existing ceremony. Bind loopback ports, give each node the other two peer URLs, and check the network, contract addresses and node identities at `/status`. The coprocessor posts the bond before its first batch. For a fresh run, verify EVM chain ID 9800 and wait for the chain's actual block heights, receipts and events. The repository's default Compose configuration and E2E script target the local devchain.
7. **Verify both transaction IDs.** Select Testnet in the public explorer. Its transaction pages use the native ID. For an EVM hash, query the native REST transaction search with `ethereum_tx.ethereumTxHash='<lowercase 0x hash>'` and check the receipt height and status. [Explorer documentation](https://docs.qorechain.io/dashboard/explorer.md) · [Explorer links for all deployments](../README.md#qorechain-addresses)

The public QoreChain Core release assets inspected for this run did not include a Darwin ARM64 binary. The operator used the protobuf message encoders from the integrity-checked TypeScript SDK 0.14.0 package, the existing QoreSign 0.1.0 install and the existing QoreSeal 0.1.0 install. Native messages were simulated before signing the final fee, broadcast and checked on-chain. The Ethereum private keys stayed on the signing host. [Core releases](https://github.com/qorechain/qorechain-core/releases) · [SDK FAQ](https://docs.qorechain.io/sdk/faq.md)

### Restarting the services on the operator Mac

The hosted Diana services now own the original committee opening material. Each node’s encrypted bundle and KEM credential are mounted only in its container. The source workstation’s opening copies were retired following the custody audit. The historical loopback launcher below requires a locally provisioned ceremony. Use the hosted API to read the active deployment. [VPS operations](../deploy/README.md) · [Custody evidence](proof/custody-diana.json)

```bash
FHISH_HOST=127.0.0.1 RAYON_NUM_THREADS=2 \
  node --import ./.data/diana/ops/runtime.mjs .data/diana/ops/service.mjs
```

With the services running, `curl -fsS http://127.0.0.1:8820/status` returns the deployed executor and settlement. The corresponding node status URLs return their index, network and committee identity. Restoring service on another host requires the original private ceremony material and persistent ciphertexts.

### Source revision and bridge peer

The original creation receipts use commit `7776f24`. The active ConfidentialQOR at `0x3e6a64ea3e8be9484f749aa8a6d69fb9dcf0bcd8` includes the supply cap from `68bef23`. Its verified source revision appears in its own transaction record. SpendMandate and the historical payment verifier use the original token. [Capped token receipt](https://explore.qore.network/tx/17C6D773D207A0D119347B8DBA223E410464F0192306B7D86CD4C7B89E266E16) · [Original deployment](../deployments/diana-original.json)

The native bridge escrow, destination receipt token and ERC-20 wrapper are deployed, and the converter binding succeeded. Both endpoints require a different peer chain ID. The committed local example uses peer 98001. A real round trip requires a live peer there and transactions on both chains. [Bridge design](use-cases/bridge.md)

### Live transaction troubleshooting

Diana refused the first duplicate-ballot test at admission with `insufficient gas for floor data gas cost: gas 180000, minimum needed 313510`. The encrypted ballot carries a large proof. A 500,000 gas limit admitted the retry, which then reverted at the ballot contract as expected before voting closed. The first attempt produced no committed receipt. [Gas limits](https://docs.qorechain.io/developer-guide/evm-development.md) · [Network FAQ](https://docs.qorechain.io/appendix/faq.md)

During lending verification, two scenarios submitted decryption requests from Bob at the same time. Diana rejected one broadcast with `replacement transaction underpriced`. Once the other request settled, the operator resumed from the recorded hashes and submitted the outstanding requests in order. All three nodes confirmed zero collateral and zero debt after the original liquidation. [Transaction nonce reference](https://docs.qorechain.io/api-reference/json-rpc-eth_-namespace.md) · [Lending evidence](proof/diana-e2e.json)

## Prior read-only checks

- `pqcVerify` on qorechain-diana accepts the exact ML-DSA-87 signatures Fhish produces and rejects a tampered
  message (`FHISH_LIVE=1 node --test packages/devchain/test/*.test.mjs`, an `eth_call`: no funds needed).
- PUSH0, TLOAD and MCOPY execute on diana (the contracts target Cancun); BLOBBASEFEE crashes the node's RPC, and
  nothing in Fhish uses it.


## Diana input admission at ingress

Current clients send the JSON field `scheme` with the exact value `fhish-tfhe-zkv2-1` to `POST /input`. The Vercel proxy and direct API share the same Diana ingress. A small Python service on the private Coolify bridge checks the declaration before Traefik forwards a proof to the existing verifier. The verifier still checks the compact-PKE proof and signs its journal record. Only the verifier can accept the proof. Traefik rejects the request if the admission service is unavailable.

On the Diana host, install the two files from `deploy/vps/input-admission.py` and `deploy/vps/install-input-admission.sh` together and run the installer. It installs a 48 MiB-limited systemd unit, checks its response, and activates a file-provider route for this host's POST /input. All Fhish containers continue to run through the update. The gateway and proof-checker source also enforce the same declaration when released.
