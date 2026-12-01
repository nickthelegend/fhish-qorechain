# Sponsored Diana sessions

The Pay page requests a single-use account from a separate HTTPS service on the Fhish VPS. A tab creates its recipient QoreSeal keys and a random session credential. The server binds the supplied public keys with that account’s registered ML-DSA signer. The tab encrypts its chosen amount and submits the existing Fhish attestation. The account sends to the project deployer, and the judge opens the sender’s remaining encrypted balance. The browser verifies the finalized result proof, the envelope signatures and the balance change. Keep the tab open until the read finishes.

The server exposes three operations to that tab. It can bind the public delivery key, submit one confidential transfer to the fixed recipient, and request the sender handle from that transfer’s actual event. It journals each signed transaction before broadcasting. A retry retrieves the same transaction. The session expires after two hours. Each account is issued only once. Signing stays with the demo operator. The tab retains the secret needed to open the committee’s response.

## Funding and limits

Run `deploy/demo/refill.sh` on the deployer’s signing workstation to replenish stock for a UTC day. It generates seven fresh accounts **on the VPS**, then sends 0.375 test QOR to each in one hybrid-signed bank transaction. The transaction also allocates 0.3 QOR for coprocessor settlement gas. The maximum bank fee is 0.075 QOR, bringing the daily ceiling to 3 QOR. Registration, wrapping, binding, payment and the read all spend from those grants. Set `FHISH_REFILL_UTC_DAY=YYYY-MM-DD` to restrict a scheduled run to one UTC date. The machine must be online with the project volume mounted. An account starts with 0.01 wrapped test QOR. The deployer credential stays on the signing workstation. After a mined payment the service sends the residual native grant to the coprocessor to cover settlement. It estimates the pending oracle read with the same gas margin as submission, reserves that gas at the service’s maximum gas price, and allows up to 0.03 QOR for the bank fee.

A durable daily reservation precedes signing. A second refill uses the receipt to skip funding. If funding was interrupted after reservation, inspect the bank receipt with memo `Fhish demo accounts YYYY-MM-DD` and compare all seven recipients to the reservation under `.data/demo-funding/` before retrying. Pre-registration checks possession of the expected ML-DSA key and reads back the target list for the token, oracle and seal registry. Unclaimed stock carries over. The service checks the window again at issue time.

An immediate SQLite transaction claims one unused account, enforcing three new leases per client IP per rolling hour and seven globally per UTC day. It stores the lease credential as a digest. Only Traefik’s configured peer addresses may supply the client IP. The browser calls this service directly so that the rate limit uses the client address. The pool returns an explicit exhausted or quota response when it cannot issue another account.

## VPS deployment

Under `/opt/hk/fhish/demo`, place `compose.yml` and copy the service’s JavaScript modules into `code/`. Create `state/` owned by UID 1000 with mode 0700. Set `TRAEFIK_IPS` in the demo Compose environment to the current IPv4 and IPv6 addresses of `coolify-proxy` on the external `coolify` network. Start the isolated service with `docker compose up -d --pull never`. It uses the installed Fhish image, its own SQLite state, and the public Diana manifest. Check the available account count at the [session service](https://fhish-demo.201-18-198-162.sslip.io/health).

## Signed-out browser check

From the repository root, run `scripts/privacy/locked.sh node deploy/web/demo-session.mjs /tmp/fhish-demo-receipts.json` with dashboard dependencies installed. The test starts two fresh headless Chromium contexts at 375 and 1440 px against the public Pay page. It spends one sponsored session per width, verifies a finalized balance and its sealed opening, and writes the two public receipts. Reusing the output path skips completed widths. Set `FHISH_CHROMIUM` to the installed Chromium executable when running outside macOS.
