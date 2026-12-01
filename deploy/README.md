# Hosting Fhish on Diana

The Vercel dashboard reads chain 9800. The payment page checks the token transfer, the oracle’s private read request and the signed public withdrawal against Diana RPC when a visitor clicks. The VPS gateway serves those reads without a signing credential. Its `/health` reports the chain ID and current block. Its `/status` and `/node0/status` through `/node2/status` report the separate worker status. [Dashboard](https://fhish-qorechain.vercel.app/) · [Verify a payment](https://fhish-qorechain.vercel.app/payment/) · [Gateway health](https://fhish-api.201-18-198-162.sslip.io/health)

From the project root, these commands use the shared machine lock, the existing dashboard install, the compiled contract ABIs and the logged-in Vercel CLI. The web release builds a committed snapshot in a temporary folder and removes it on exit. The VPS release copies the gateway, Compose files and two public Diana records into `/opt/hk/fhish` using the pinned SSH host identity. It uses the VPS’s installed Node image.

```sh
scripts/privacy/locked.sh deploy/vps/release.sh
scripts/privacy/locked.sh deploy/web/release.sh
```

The web release checks the production alias in Chromium at 375 and 1440 pixels after Vercel publishes it. To repeat that check independently, run `scripts/privacy/locked.sh node deploy/web/check.mjs`.

## Worker provisioning

The four signing workers use an amd64 engine built on the VPS from the locked Rust dependencies. Stage only the three entries from `packages/engine` (`Cargo.toml`, `Cargo.lock`, and `src/`) in `/opt/hk/fhish/engine-src`. Copy `build-engine.sh` and `rustc-wrapper.sh` beside that directory. Check available RAM and swap before compiling. The build uses two Cargo jobs and the installed `node:24-alpine` image. The Rust toolchain and its Cargo cache live in the disposable builder.

```sh
# On the VPS
cd /opt/hk/fhish
flock /opt/hk/.build.lock ./build-engine.sh
# On the workstation, from the repository root
scripts/privacy/locked.sh deploy/vps/build-runtime.sh
```

For an initial migration, `node deploy/vps/provision.mjs` transfers the original checkpoint, ciphertexts and role-specific credentials through SSH. It checks the signers against the manifest and refuses to overwrite a provisioned store. The `state/public` mount contains only the public TFHE key files. Each worker has one writable data directory, a read-only signing secret and its own read-only ceremony material. A decryption worker opens its QoreSeal envelope on a private pipe to its native engine. Its cgroup disables swap and its core-dump limit is zero.

```sh
cd /opt/hk/fhish
docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --wait coprocessor
flock /opt/hk/.build.lock bash operator-users.sh
# Set FHISH_RELAYER_ENABLED=1 in .env, then apply the gateway configuration.
docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --wait gateway
python3 audit-custody.py
```

The workers check their Diana signer address and TFHE key set at startup. The coprocessor opens a hybrid-signed window scoped to settlement. The nodes scope theirs to settlement and the oracle. Each checks its window before writing and renews an expired or insufficient window with its own credentials. Native and EVM fees come from the corresponding testnet account.

The public gateway forwards encrypted inputs, status, ciphertext and proof reads, and sealed user-decryption responses. Committee partials and signature exchange use the private service network. The operator controls the VPS and therefore all four roles.

## Diana input verifier

The hosted coprocessor runs two native processes. The input verifier checks the browser’s packed TFHE proof using the public compact key, CRS and request domain. On success the coprocessor signs the expanded ciphertext digest with its registered ML-DSA-87 key. The existing evaluator continues processing settled operations. The deployment policy records the active image, signing-service source hash, both executable hashes and both public parameter pins. [Deployment policy](../docs/proof/input-policy-diana.json) · [Diana commitment](https://explore.qore.network/tx/1D8F9CB414CFC5B936D27EA42890A92A612FA3CD32C1808974C70CE79737F5D5)

To rebuild, stage the policy’s engine revision in `/opt/hk/fhish/proof-release/engine` with its `Cargo.lock`, then place `deploy/vps/rustc-wrapper.sh` beside it as `wrapper.sh`. Check free RAM and swap, then run `build-input-verifier.sh` under the VPS build lock. It tests the CPU build and writes `bin/fhish-input-verifier`. Keep the installed public `crs.bin` and `key_set.json` for this deployment. Restore those public files from this epoch when provisioning a replacement. The manifest pins must match before the service can issue an attestation. [Native build](vps/build-input-verifier.sh) · [Initial CRS generation](vps/prepare-input-crs.sh)

From the workstation, `scripts/privacy/locked.sh deploy/vps/build-runtime.sh --proven-coprocessor` builds the Node service image with the historical evaluator. With the verifier binary, public files and matching manifest installed, apply the service definitions on the VPS.

```sh
cd /opt/hk/fhish
flock /opt/hk/.build.lock docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --no-deps --force-recreate --wait coprocessor gateway
python3 audit-custody.py
```

Check the scheme and pins at `/status`. Both `/keys/public` and `/keys/crs` serve binary responses through the Vercel proxy. The browser verifies their hashes before proving. [Live gateway status](https://fhish-qorechain.vercel.app/api/fhish/status)

## Operator accounts and continuous replay

On the provisioned VPS the release script reconciles non-login accounts `fhish-node0`, `fhish-node1`, and `fhish-node2`. It assigns each worker its existing role directory in place and rolls the containers one at a time. The live UID, read-only mounts, swap limits and sibling-envelope checks are recorded in the [operator audit](../docs/proof/operator-users-diana.json). All three workers share the VPS kernel and its team administrator.

The watchtower uses the existing Linux evaluator image, the public TFHE keys, its own persistent directory and a restart policy. It needs no signing credential. It indexes events from the settlement deployment block, checks the batch count against the contract, and evaluates leaves in posting order, including invalidated and replacement batches. A completed replay is cached by deployment, key set, evaluator binary and posting transaction. Unavailable operations are retried. The status includes the indexed head, per-batch chain status, unavailable inputs and pairs of differing ciphertext digests. Compare its head and completion timestamp with Diana when using a reading. Older workstation and Linux builds can produce different serialized noise bits for equal plaintexts. Only the on-chain committee ruling establishes fraud. Anyone can run the CLI to submit a bonded challenge during the window. [Public watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Challenge and replay](../packages/node/src/watchtower.mjs)

The three Diana committee workers each have a 768 MiB memory limit with swap disabled. In the isolated fraud drill, the first two workers peaked at 552 and 566 MiB while comparing ciphertexts and signing their ruling. Both exceeded the former 384 MiB production limit. Docker applied the higher limit to the three running Diana workers in place. [Measured memory and verified worker identities](../docs/proof/committee-memory-diana.json)
