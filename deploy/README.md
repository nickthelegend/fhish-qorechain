# Hosting Fhish on Diana

The Vercel dashboard reads chain 9800. The payment page checks the token transfer, the oracle’s private read request and the signed public withdrawal against Diana RPC when a visitor clicks. The VPS gateway serves those reads without a signing credential. Its `/health` reports the chain ID and current block. Its `/status` and `/node0/status` through `/node2/status` report the separate worker status. [Dashboard](https://fhish-qorechain.vercel.app/) · [Verify a payment](https://fhish-qorechain.vercel.app/payment/) · [Gateway health](https://fhish-api.201-18-198-162.sslip.io/health)

From the project root, these commands use the shared machine lock, the existing dashboard install, the compiled contract ABIs and the logged-in Vercel CLI. The web release builds a committed snapshot in a temporary folder and removes it on exit. The VPS release copies the gateway, Compose files and two public Diana records into `/opt/hk/fhish` using the pinned SSH host identity. It uses the VPS’s installed Node image.

```sh
scripts/privacy/locked.sh deploy/vps/release.sh
scripts/privacy/locked.sh deploy/web/release.sh
```

The web release checks the production alias in Chromium at 375 and 1440 pixels after Vercel publishes it. To repeat that check independently, run `scripts/privacy/locked.sh node deploy/web/check.mjs`.

## Worker provisioning

The gateway returns HTTP 503 for relayer routes until the service operator provisions the signing roles. A new payment needs the native TFHE engine, the original ciphertexts and matching Diana keys. A fresh ceremony produces a different key set. A user reveal also requires a funded wallet with a valid scoped Diana EVM window and an ML-DSA identity matching the native registration and seal-key binding.

The deployment overlay expects the following on the VPS:

- A Linux amd64 Fhish runtime image containing the native engine, Node services and contract ABIs. Set `FHISH_RELAYER_IMAGE` in `.env` to its local tag or immutable image ID.
- One mode-600 `.env.coprocessor`, `.env.node0`, `.env.node1` and `.env.node2`. Each contains only that role’s `FHISH_SIGNER_KEY`. The worker checks its derived address against the live deployment manifest.
- `state/coprocessor/` with the original `keys/tfhe/` evaluation and public encryption material, `keys/coprocessor.mldsa.seed`, `coprocessor/state.json` and `coprocessor/ct/`.
- Each `state/nodeN/` with its own `keys/nodeN/` ceremony files, the shared evaluation material under `keys/tfhe/` and writable `nodeN/` state. Each container mounts only its role directory. Worker ports are private to the Compose network.

With those prerequisites provisioned, start the workers under the server build lock. Confirm that the four containers report healthy, the committee hashes match Diana, and the workers stay within host memory under a payment. Enable routing by setting `FHISH_RELAYER_ENABLED=1` in the mode-600 gateway `.env` and recreating the gateway. The overlay limits are starting limits. The read-only gateway’s memory measurement does not measure the TFHE workload.

```sh
cd /opt/hk/fhish
flock /opt/hk/.build.lock docker compose -f compose.yml -f compose.relayer.yml up -d --pull never --wait coprocessor node0 node1 node2
docker compose -f compose.yml up -d --pull never --force-recreate gateway
```

The public gateway permits the browser input, status, ciphertext and proof reads, and sealed user decryption routes. Peer partials, committee signature exchange and the local fault drill stay off its public routing table. The web check reads real receipts and runs the settlement contract’s inclusion check. A new signed payment and delivery require the four provisioned services above.
