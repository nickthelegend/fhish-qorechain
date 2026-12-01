# Sponsored Diana sessions

The Pay page requests a single-use account from a separate HTTPS service on the Fhish VPS. A tab creates its recipient QoreSeal keys and a random session credential. The server binds the supplied public keys with that account’s registered ML-DSA signer. The tab encrypts its chosen amount and submits the existing Fhish attestation. The account sends to the project deployer, and the judge opens the sender’s remaining encrypted balance. The browser verifies the finalized result proof, the envelope signatures and the balance change. Keep the tab open until the read finishes.

The server exposes three operations to that tab. It can bind the public delivery key, submit one confidential transfer to the fixed recipient, and request the sender handle from that transfer’s actual event. It journals each signed transaction before broadcasting. A retry retrieves the same transaction. The session expires after two hours. Each account is issued only once. Signing stays with the demo operator. The tab retains the secret needed to open the committee’s response.

## Funding and limits

The judging budget covers one new single-use account per UTC day on December 6–15 and one verification account before judging. Each receives up to 0.375 native test QOR and wraps 0.01 QOR for Pay. A dedicated VPS wallet sent 0.100 QOR for the preview and sends 0.104545 QOR per judging refill to the coprocessor for settlement gas. The deployer funds the wallet once, with a total debit capped at 6 QOR including fees. The account’s residual native balance helps reimburse settlement after payment. [Budget, activation and recovery](../../docs/DEPLOY.md#sponsored-demo-refill-on-the-vps)

The refill worker records each reservation and signed bank transaction before broadcast. It checks the account’s registered ML-DSA key, verifies the token, oracle and seal registry window, and confirms the wrap before marking an account ready. Unclaimed stock carries over. The session service checks the window again at issue time.

An immediate SQLite transaction claims one unused account, enforcing three new leases per client IP per rolling hour and seven globally per UTC day. It stores the lease credential as a digest. Only Traefik’s configured peer addresses may supply the client IP. The browser calls this service directly so that the rate limit uses the client address. The pool returns an explicit exhausted or quota response when it cannot issue another account.

## VPS deployment

The existing session pool lives under `/opt/hk/fhish/demo/state/` (owner UID 1000, mode 0700). Keep `TRAEFIK_IPS` set to the trusted Coolify proxy addresses on the external `coolify` network. The activation command installs the refill worker in this Compose project and updates the gateway. [Activation instructions](../../docs/DEPLOY.md#sponsored-demo-refill-on-the-vps) · [Session and refill health](https://fhish-demo.201-18-198-162.sslip.io/health)

If Pay reports “Cannot verify the client address” after a reboot, use this command on the VPS to check the current proxy addresses.

```sh
docker inspect --format '{{with index .NetworkSettings.Networks "coolify"}}{{.IPAddress}} {{.GlobalIPv6Address}}{{end}}' coolify-proxy
```

Update only `TRAEFIK_IPS` in `/opt/hk/fhish/demo/.env` to the comma-separated addresses from that network. Preserve the sealed refill wallet and the file’s 0600 mode. From that directory run `docker compose up -d --no-deps --no-build --pull never --wait sessions`. A signed-out session checks the proxy boundary.

## Signed-out browser check

From the repository root, run `scripts/privacy/locked.sh node deploy/web/demo-session.mjs /tmp/fhish-demo-receipts.json` with dashboard dependencies installed. The test starts two fresh headless Chromium contexts at 375 and 1440 px against the public Pay page. It spends one sponsored session per width, verifies a finalized balance and its sealed opening, and writes the two public receipts. Reusing the output path skips completed widths. Set `FHISH_CHROMIUM` to the installed Chromium executable when running outside macOS.

For one post-deployment payment, use a fresh output path and pass `1440` or `375` after it. Only that viewport claims a session.
