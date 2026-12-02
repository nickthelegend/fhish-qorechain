# Reproducing a private opening

The redacted protocol journals in this directory publish ciphertext digests and blinded commitments in place of private amounts, balances, scores and votes. The sponsored browser and scanner fixtures explicitly disclose their volunteer’s test inputs for reproduction. Public deposits, withdrawals, verdicts, gas fees, request IDs and signer bitmaps come from public transactions. Earlier Git revisions and copies of the original reports contain historical test openings.

For a fresh local run, follow the “Run it” instructions in the [project README](../../README.md), then run `node packages/node/src/e2e.mjs` from the repository root. The recipient opens its signed envelopes locally. Inspect the private journal under `.data/proof/` on that machine. The report under `docs/proof/` contains the redactions. Each run generates fresh ciphertexts.

For a historical Diana read, use its request transaction and handle with the original recipient’s QoreSeal key. The existing `openDelivery` implementation verifies the committee signatures, recipient binding and ciphertext digest before combining the shares. Compare the returned digest to `ciphertextDigest` in the published record. Where a legacy journal lacked a ciphertext digest, `commitment` is HMAC-SHA-256 over the JSON array of filename, field path and original value, using an operator-held random opening secret. An operator with the original journal and secret can verify the commitment locally. A public reader can independently verify chain receipts and rerun the scenario with their own keys. [Recipient implementation](../../packages/node/src/client.mjs)

Run `node scripts/privacy/publication.mjs` to scan the published fields and disclosure phrases. Run `node scripts/privacy/check.mjs` for the historical evidence and positive scanner controls. Copy only the sanitized report into a publication. [Publication filter](../../scripts/privacy/publication.mjs)

## December 2 screening evidence

The [RPC and REST readback](screening-diana.json) includes contract code, addresses, signed batch 67, the Pay calldata scan, the auction reveal and the OTC fill. See [test output](screening-tests.txt), the [release install](release-install.txt) and the [claims audit](../CLAIMS-AUDIT.md) for each check’s scope.

## Auction and Trade demo records

`apps-browser-diana.json` records the signed-out browser runs of the Auction and Trade tabs, with screenshots at 1440 and 375 px in `apps/`. `apps-api-trade-diana.json` records the first Trade session, driven through the same public session API by a Node client. `apps-privacy-scan-diana.json` searches every transaction of those runs for the visitor's amounts as 8-byte and 32-byte words. These records publish the visitor's own bid, size and price, because they are the test inputs the search looks for. The demo bidders’ records expose their addresses and bid handles. The published scan tests the visitor’s known inputs. Repeat the search with `node scripts/privacy/apps-scan.mjs <output> docs/proof/apps-browser-diana.json docs/proof/apps-api-trade-diana.json`.
