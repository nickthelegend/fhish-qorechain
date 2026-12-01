# Hosting Fhish on Diana

The Vercel dashboard reads chain 9800. The payment page checks the token transfer, the oracle’s private read request and the signed public withdrawal against Diana RPC when a visitor clicks. The VPS gateway serves those reads without a signing credential. Its `/health` reports the chain ID and current block. Its `/status` and `/node0/status` through `/node2/status` report the separate worker status. [Dashboard](https://fhish-qorechain.vercel.app/) · [Verify a payment](https://fhish-qorechain.vercel.app/payment/) · [Gateway health](https://fhish-api.201-18-198-162.sslip.io/health)

From the project root, these commands use the shared machine lock, the existing dashboard install, the compiled contract ABIs and the logged-in Vercel CLI. The web release builds a committed snapshot in a temporary folder and removes it on exit. The VPS release copies the gateway, Compose files and two public Diana records into `/opt/hk/fhish` using the pinned SSH host identity. It uses the VPS’s installed Node image.

```sh
scripts/privacy/locked.sh deploy/vps/release.sh
scripts/privacy/locked.sh deploy/web/release.sh
```

The web release checks the production alias in Chromium at 375 and 1440 pixels after Vercel publishes it. To repeat that check independently, run `scripts/privacy/locked.sh node deploy/web/check.mjs`.

## Worker provisioning

The four workers use an amd64 engine built on the VPS from the locked Rust dependencies. Stage only the three entries from `packages/engine` (`Cargo.toml`, `Cargo.lock`, and `src/`) in `/opt/hk/fhish/engine-src`. Copy `build-engine.sh` and `rustc-wrapper.sh` beside that directory. Check available RAM and swap before compiling. The build uses two Cargo jobs and the installed `node:24-alpine` image. The Rust toolchain and its Cargo cache live in the disposable builder.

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
docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --wait coprocessor node0 node1 node2
# Set FHISH_RELAYER_ENABLED=1 in .env, then apply the gateway configuration.
docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --wait gateway
python3 audit-custody.py
```

The workers check their Diana signer address and TFHE key set at startup. The coprocessor opens a hybrid-signed window scoped to settlement. The nodes scope theirs to settlement and the oracle. Each checks its window before writing and renews an expired or insufficient window with its own credentials. Native and EVM fees come from the corresponding testnet account.

The public gateway forwards encrypted inputs, status, ciphertext and proof reads, and sealed user-decryption responses. Committee partials and signature exchange use the private service network. The operator controls the VPS and therefore all four roles.
