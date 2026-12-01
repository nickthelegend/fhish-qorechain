# Fhish developer documentation

Fhish contracts use handles to encrypted values. Applications grant reads or publish selected results. On Diana one operator controls the two-of-three decryption quorum. The hosted docs include executable examples, a searchable Solidity and SDK reference, and receipts from QoreChain Diana. [Introduction](https://fhish-qorechain.vercel.app/docs/) · [Claims audit and readback](CLAIMS.md) · [Try without a wallet](https://fhish-qorechain.vercel.app/#/pay)

| Task | Guide | Repository evidence |
| --- | --- | --- |
| Deploy your first encrypted computation | [Quickstart](https://fhish-qorechain.vercel.app/docs/quickstart/) | [Package-consumer run](proof/consumer-install.json) |
| Verify an input, batch or opening | [Input proofs](https://fhish-qorechain.vercel.app/docs/input-proofs/) · [Settlement](https://fhish-qorechain.vercel.app/docs/settlement/) · [Threshold delivery](https://fhish-qorechain.vercel.app/docs/decryption/) | [Ceremony verification checklist](CEREMONY.md) · [Gateway policy](proof/input-policy-diana.json) · [Final batch checks](proof/claims-diana-readback.json#L956) · [Recorded browser opening](proof/post-reboot-payment-diana.json) |
| Build a contract or client | [Solidity](https://fhish-qorechain.vercel.app/docs/fhe/) · [Contract interfaces](https://fhish-qorechain.vercel.app/docs/interfaces/) · [SDK](https://fhish-qorechain.vercel.app/docs/sdk/) | [Example projects](../examples/README.md) · [Node SDK guides](use-cases/README.md) |
| Run an encrypted token | [Confidential token standard](https://fhish-qorechain.vercel.app/docs/token-standard/) · [Upstream compatibility](https://fhish-qorechain.vercel.app/docs/compatibility/) | [COMPAT matrix](COMPAT.md) |
| Compare native and EVM payments | [Fhish Native](https://fhish-qorechain.vercel.app/docs/cosmos/) · [Cross-VM receipt 84](https://fhish-qorechain.vercel.app/docs/cross-vm/) | [Local two-VM payment](cosmos/payment.json) · [Governance outcome](cosmos/GOVERNANCE.md) |
| Run or inspect the services | [Self-host the relayer](https://fhish-qorechain.vercel.app/docs/relayer/) · [Watchtower](https://fhish-qorechain.vercel.app/docs/watchtower/) · [QoreChain kits and MCP](https://fhish-qorechain.vercel.app/docs/qorechain/) | [Independent node handoff](OPERATORS.md) · [Hosting](../deploy/README.md) · [Deployment manifest](../deployments/diana.json) |
| Evaluate security and cost | [Threat model and audit](https://fhish-qorechain.vercel.app/docs/threat-model/) · [Performance](https://fhish-qorechain.vercel.app/docs/performance/) | [Privacy findings](PRIVACY.md) · [Solidity review](audit/README.md) · [Measurements](PERFORMANCE.md) |
| Inspect a deployment or packed release | [Diana deployments](https://fhish-qorechain.vercel.app/docs/deployments/) · [Changelog](https://fhish-qorechain.vercel.app/docs/changelog/) · [FAQ](https://fhish-qorechain.vercel.app/docs/faq/) | [Test results](../TESTING.md) · [Public evidence](proof/README.md) |

Read the whitepaper in [Markdown](whitepaper/FHISH-WHITEPAPER.md) or [download the PDF](whitepaper/fhish-whitepaper.pdf).

## Verify the hosted reader

Run `python3 deploy/web/check-static.py https://fhish-qorechain.vercel.app` from the repository root to fetch the sitemap and read every listed page with curl. The check validates the raw HTML, topic links, operator disclosure and proof index. [Recorded curl results](proof/crawl-diana.json) · [Live proof index](https://fhish-qorechain.vercel.app/proof)

From a checkout with workspace dependencies, Chromium, Foundry, Python 3, curl and Docker Compose installed, run `forge build --root packages/contracts` and `node packages/dashboard/scripts/gen.mjs` to prepare the current ABIs. The browser checks below visit each route at 375 and 1440 px and extract the displayed examples. The link checker verifies the native transaction hashes behind Diana explorer links. The snippet checker compiles the displayed Solidity and estimates gas for the Double constructor on Diana with a read-only RPC call. Commands that need an operator host or funded signer receive shell syntax checks. Set `FHISH_CHROMIUM` to use a specific Chrome executable.

```sh
(
  set -eu
  output=$(mktemp -d)
  trap 'rm -r "$output"' EXIT
  site=https://fhish-qorechain.vercel.app
  checks=packages/dashboard/src/docs/checks
  node "$checks/reader.mjs" "$site" "$output"
  python3 "$checks/links.py" "$site" "$output/links.json"
  FHISH_DOCS_LIVE=1 node "$checks/snippets.mjs" "$output/snippets.json"
)
```
