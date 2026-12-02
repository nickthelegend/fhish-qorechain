# Use cases

A payroll clerk can pay a team, a bidder can compete for a lot, and a borrower can pledge collateral while keeping their amounts encrypted. Fhish records TFHE operations on QoreChain. The Node SDK encrypts inputs locally, verifies ML-DSA-87 signatures and opens reader-bound ML-KEM-1024 + X25519 envelopes. [SDK](../../packages/node/src/usecases/index.mjs) · [Delivery checks](../../packages/node/src/client.mjs)

## Guides

| Application | What becomes public |
| --- | --- |
| [Confidential token](token.md) | Participants, registration, grants, requests, deposits and completed withdrawal amounts |
| [Sealed-bid auction](auction.md) | Bidders, common deposit, deadline and winning bidder |
| [Private payroll](payroll.md) | Employer, employees, run ID and payslip handles |
| [Confidential OTC swap](swap.md) | Maker, taker and token pair |
| [Private lending](lending.md) | Participants, collateral requirement and calls to liquidate |
| [Encrypted voting](voting.md) | Voter addresses, deadline and final yes count |
| [Salary band and credit check](score.md) | Model parameters, applicant addresses and decision bits |
| [Private airdrop](airdrop.md) | Recipient list and which addresses claimed |
| [Agent spend mandate](mandate.md) | Agent, approved payees and payment attempts |
| [Private inheritance](https://fhish-qorechain.vercel.app/docs/inheritance/) | Named heir, maturity block and claim. The packaged claim ran on the devchain |
| [Salary band runner](https://fhish-qorechain.vercel.app/docs/salary-band/) | Public bounds and an inclusive yes/no decision on Diana |
| [Two-chain bridge](bridge.md) | Source deposits, destination issuance and redemptions |

## Connect a wallet

From a checkout with Foundry artifacts built, import the SDK from the repository root. Supply your own wallet client, deployment manifest, local seal keys, relayer URL and committee URLs. Use the current manifest from the same network as the relayer. On Diana it pins the compact public key, CRS and required proof scheme. The manifest also identifies the oracle and seal registry. Obtain the expected committee key hashes from your trusted deployment. Register the wallet's seal key once. On Diana, register its ML-DSA key on the chain first.

```js
import { useCases } from "./packages/node/src/usecases/index.mjs";

const sdk = useCases({
  network, pub, wallet, dep, relayer, nodeUrls, committeeKeyHashes, sealKeys,
});
await sdk.register(mldsa);
const token = sdk.token(tokenAddress);
await token.send(recipient, 250_000n);
```

Private reads need a final settlement batch. The local devchain mines on demand. Use the dashboard’s Advance challenge window control after the batch posts. On a live chain, the SDK waits for the finality window to pass.

Each guide shows calls by the wallet that needs to sign them. Token amounts are integers in confidential base units. An application that pulls funds needs an encrypted allowance or an unexpired operator permission from the holder. Supply a configured token address when deploying each application. The scenarios deploy separate instances so their reserves and permissions are independently inspectable.

## Find the deployed instances

The Diana manifest lists the application addresses under useCases, including Cash, PrivatePayroll and SealedAuction. The local harness records each deployment address and creation transaction in the Use case deployments step of its proof. Use the manifest or proof from the same deployment as the relayer.

The Diana verification covers the confidential token and all eight applications. The bridge endpoints are deployed there. The recorded two-chain round trip uses the local networks.

[Diana deployment manifest](../../deployments/diana.json) · [Diana transactions and scenario coverage](../proof/diana-e2e.json)

## Run all scenarios

The full harness deploys each application, checks exact threshold-decrypted values and verifies settlement receipts. It uses a second local EVM for the bridge. Docker startup resets the local demo stack. Follow the relayer guide in a disposable checkout to configure the public TFHE volume override, start the services with the drill enabled and check their status. Set `FHISH_ENABLE_DRILL=1` before bootstrap. Keep the same Compose project variables for the commands below.

[Local relayer setup](https://fhish-qorechain.vercel.app/docs/relayer/#start-a-local-deployment)

```sh
FHISH_E2E_EXTERNAL=1 node packages/node/src/e2e.mjs
docker compose -p "$FHISH_DOCKER_PROJECT" --profile watch run --rm watchtower \
  node packages/node/bin/fhish-watch.mjs scan --network local --coprocessor http://coprocessor:8701
scripts/docker-up.sh down
```

[Executable scenarios](../../packages/node/src/usecases/scenarios.mjs) · [Docker proof](../proof/use-cases-docker.json) · [In-process proof](../proof/use-cases-local.json) · [Full watchtower replay](../proof/use-cases-replay.json) · [Suite results](../proof/use-cases-suites.json) · [Testing](../../TESTING.md)
