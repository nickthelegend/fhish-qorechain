# Fhish developer documentation

Fhish lets contracts compute on private values and choose which outputs a person or another contract can read. The hosted docs include executable examples, a searchable Solidity and SDK reference, and receipts from QoreChain Diana. [Introduction](https://fhish-qorechain.vercel.app/docs/) · [Try without a wallet](https://fhish-qorechain.vercel.app/#/pay)

| Task | Guide | Repository evidence |
| --- | --- | --- |
| Deploy your first encrypted computation | [Quickstart](https://fhish-qorechain.vercel.app/docs/#quickstart) | [Package-consumer run](proof/consumer-install.json) |
| Verify an input, batch or opening | [Input proofs](https://fhish-qorechain.vercel.app/docs/#input-proofs) · [Settlement](https://fhish-qorechain.vercel.app/docs/#settlement) · [Threshold delivery](https://fhish-qorechain.vercel.app/docs/#decryption) | [Diana policy](proof/input-policy-diana.json) · [RDK payload](RDK.md) |
| Build a contract or client | [Solidity](https://fhish-qorechain.vercel.app/docs/#fhe) · [Contract interfaces](https://fhish-qorechain.vercel.app/docs/#interfaces) · [SDK](https://fhish-qorechain.vercel.app/docs/#sdk) | [Example projects](../examples/README.md) · [Node SDK guides](use-cases/README.md) |
| Run an encrypted token | [Confidential token standard](https://fhish-qorechain.vercel.app/docs/#token-standard) · [Upstream compatibility](https://fhish-qorechain.vercel.app/docs/#compatibility) | [COMPAT matrix](COMPAT.md) |
| Compare native and EVM payments | [Fhish Native](https://fhish-qorechain.vercel.app/docs/#cosmos) · [Cross-VM receipt 84](https://fhish-qorechain.vercel.app/docs/#cross-vm) | [Two-VM payment](cosmos/payment.json) · [Governance outcome](cosmos/GOVERNANCE.md) |
| Run or inspect the services | [Self-host the relayer](https://fhish-qorechain.vercel.app/docs/#relayer) · [Watchtower](https://fhish-qorechain.vercel.app/docs/#watchtower) · [QoreChain kits and MCP](https://fhish-qorechain.vercel.app/docs/#qorechain) | [Hosting](../deploy/README.md) · [Deployment manifest](../deployments/diana.json) |
| Evaluate security and cost | [Threat model and audit](https://fhish-qorechain.vercel.app/docs/#threat-model) · [Performance](https://fhish-qorechain.vercel.app/docs/#performance) | [Privacy findings](PRIVACY.md) · [Solidity review](audit/README.md) · [Measurements](PERFORMANCE.md) |
| Verify a release | [Diana deployments](https://fhish-qorechain.vercel.app/docs/#deployments) · [Changelog](https://fhish-qorechain.vercel.app/docs/#changelog) · [FAQ](https://fhish-qorechain.vercel.app/docs/#faq) | [Test results](../TESTING.md) · [Public evidence](proof/README.md) |

Read the whitepaper in [Markdown](whitepaper/FHISH-WHITEPAPER.md) or [download the PDF](whitepaper/fhish-whitepaper.pdf).
