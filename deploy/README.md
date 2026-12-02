# Hosting Fhish on Diana

ZK input proofs are live on Diana. The hosted input gateway records its pairing check before forwarding a valid submission to the attestor. [Verifier transcript](../docs/proof/input-verifier-diana.json) · [Accepted payment](https://explore.qore.network/tx/C7860D4AA87593D6A799AA4E0941529678FCE567C8424A20A2A66FFECB5425E5) · [Cross-account rejection](https://explore.qore.network/tx/CBE55D9F703A2680076B16C54B7365E1C26DED185FD744A1DF8CFAE580EA0367) · [Unsigned-input rejection](https://explore.qore.network/tx/A6EAFAD61976432300917729CF2BD23B0E7D7001781ABE5BE9ED5A515AA9DA4C)

The Vercel dashboard reads chain 9800. The payment page checks the token transfer, the oracle’s private read request and the signed public withdrawal against Diana RPC when a visitor clicks. The VPS gateway serves those reads without a signing credential. Its `/health` reports the chain ID and current block. Its `/status` and `/node0/status` through `/node2/status` report the separate worker status. [Dashboard](https://fhish-qorechain.vercel.app/) · [Verify a payment](https://fhish-qorechain.vercel.app/payment/) · [Gateway health](https://fhish-api.201-18-198-162.sslip.io/health)

From the project root, these commands use the shared machine lock, the existing dashboard install, the compiled contract ABIs and the logged-in Vercel CLI. The web release builds a committed snapshot in a temporary folder and removes it on exit. The VPS release copies the gateway, Compose files and two public Diana records into `/opt/hk/fhish` using the pinned SSH host identity. It uses the VPS’s installed Node image.

```sh
scripts/privacy/locked.sh deploy/vps/release.sh
scripts/privacy/locked.sh deploy/web/release.sh
```

The web release checks the production alias in Chromium at 375 and 1440 pixels after Vercel publishes it. To repeat that check independently, run `scripts/privacy/locked.sh node deploy/web/check.mjs`.

## Worker provisioning

The hosted services use the installed Linux amd64 images. Build replacement images and run integration tests on the workstation under the shared heavy lock or on a separate memory-limited builder. The 7.8 GiB VPS is for serving traffic. Transfer the finished image with `docker save` and `docker load` and use `docker compose up -d --no-build --pull never` to deploy it. Keep the image tag and verifier digest paired with the release.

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

For a replacement verifier, compile the policy’s engine revision and locked Cargo dependencies on the separate Linux amd64 builder. Check the executable against the policy’s verifier SHA-256 before installing it in `/opt/hk/fhish/proof-release/bin/`. Preserve this epoch’s public `crs.bin` and `key_set.json`. The manifest pins must match before the service can issue an attestation. With the image, verifier and public files installed, apply the service definitions on the VPS.

```sh
cd /opt/hk/fhish
flock /opt/hk/.build.lock docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --no-deps --force-recreate --wait coprocessor gateway
python3 audit-custody.py
```

Check the scheme and pins at `/status`. Both `/keys/public` and `/keys/crs` serve binary responses through the Vercel proxy. The browser verifies their hashes before proving. [Live gateway status](https://fhish-qorechain.vercel.app/api/fhish/status)

## Operator accounts and continuous replay

On the provisioned VPS the release script reconciles non-login accounts `fhish-node0`, `fhish-node1`, and `fhish-node2`. It assigns each worker its existing role directory in place and rolls the containers one at a time. The live UID, read-only mounts, swap limits and sibling-envelope checks are recorded in the [operator audit](../docs/proof/operator-users-diana.json). All three workers share the VPS kernel and its team administrator.

The read-only watchtower uses the original Diana key set and two replay epochs. For batches 0–48, it checks the posted transaction, root, sequence range and executor events against the output digests of a replay on Apple M4. The committed transcript is mounted read-only. Starting at batch 49 it replays with the pinned Linux binary and one Rayon thread. The status exposes the older cross-build comparisons for each batch. Linux results are cached by deployment, key set, engine hash and posting transaction. Unavailable operations are retried. When changing the producer evaluator or its thread configuration, close the current epoch and record the last posting before switching. Settlement V1 carries no engine identifier. [Public watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status) · [Workstation replay](../docs/proof/watchtower-workstation-diana.json)

For Hando orders executed through Cosmos `MsgExecuteEVM`, the Ethereum log index can omit every operation. The watchtower reads the native calldata and historical state from Diana, verifies the missing executor transitions, and replays the corresponding leaves. In `/watchtower/status`, `reconstructedFromCalldata` counts those leaves. Each affected batch lists their sequences, execution blocks and native transaction hashes in `replay.calldataOperations`. [Batch 173 native execution](https://explore.qore.network/tx/CCFA6F81309140A5645312A31095D9ACAFD2E3154333C6A4AE16857D40404DC2)

The three Diana committee workers each have a 768 MiB memory limit with swap disabled. In the isolated fraud drill, the first two workers peaked at 552 and 566 MiB while comparing ciphertexts and signing their ruling. Both exceeded the former 384 MiB production limit. Docker applied the higher limit to the three running Diana workers in place. [Measured memory and verified worker identities](../docs/proof/committee-memory-diana.json)

## Public proof checks and replay

Stage the two Compose files, gateway, proof-log and proof-checks modules and proof-services.sh in the existing Diana installation. The standard VPS release script does this. On a provisioned host, proof-services.sh generates a dedicated journal signer once and brings up only the 160 MiB checker and 128 MiB gateway using cached images. The log service mounts its own seed, journal, public CRS, compact key and verifier. The gateway mounts the public evaluation key, binaries and ciphertext directory read-only. The 128 MiB journal fails closed at capacity. Preserve the SQLite database and signing key across deployments. [Public verification](../docs/COMPAT.md#replay-the-signed-proof-check-log) · [Replay command](../packages/dashboard/src/docs/pages/watchtower.mdx)
