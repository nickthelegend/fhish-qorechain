# @fhish/sdk

Encrypt a private value on the user's device, submit its attested handle to a Solidity contract, and open a result for an authorized wallet. Install the [v0.1.0 release tarballs](https://github.com/nickthelegend/fhish-qorechain#install-the-release) with npm. Node 22+ loads node-tfhe. Browser bundlers select tfhe and initialize its WASM on first encryption. With Vite, exclude tfhe from dependency prebundling.

```js
import { encrypt, fetchProofKeys, attestInput, verifyInput, viemClients, userDecrypt } from "@fhish/sdk";
import { networks } from "@fhish/solidity";
const deployment = networks.diana;
const { pub, wallet } = viemClients({ chainId: 9800, account });
const input = { ty: 5, app, user: account.address };
const { publicKey, crsBytes } = await fetchProofKeys(relayer, deployment);
const context = { ...input, chainId: deployment.chainId, executor: deployment.executor };
const list = await encrypt(publicKey, 21n, { crsBytes, context });
const attestation = await attestInput(relayer, { ...input, list });
if (!await verifyInput(pub, deployment.executor, input, attestation)) throw Error("Invalid attestation");
// Send attestation.handle and attestation.proof to your application, then read its output handle.
const { value } = await userDecrypt({ pub, wallet, deployment, relayer, nodeUrls, sealKeys, handle });
```

Supply the operator's trusted relayer URL for the public encryption key and the URLs of the three decryption nodes. Supply an unlocked viem account, or pass the address and an EIP-1193 provider to viemClients. Open a Diana EVM window covering the application, registry and oracle. Boolean input uses ty 0 and a boolean. Unsigned 64-bit input uses ty 5 and a bigint.

Keep the recipient's QoreSeal keypair in their wallet. Before the first private read, call generateSealKeys and registerSealKey with the account's chain-registered ML-DSA-87 public key and signing callback. Persist the keypair securely across sessions. To open a request made by an app for its auditor, call openDelivery with the transaction receipt. Both paths verify final settlement, committee identity, envelope signatures, recipient binding and overlapping key shares before combining results.

Browser hosting needs a secure context with Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp for TFHE's shared WebAssembly memory. The create-fhish-app starter configures these headers for Vite development and preview.


## Proven encrypted inputs

For a proof-enabled EVM deployment, obtain the key and CRS pins from its deployment manifest. The browser and Node entry points accept the same proof parameters. Fetch the public material once per epoch and produce a new proof for each input.

```js
import { attestInput, encrypt, fetchProofKeys, verifyInput } from "@fhish/sdk";

const { publicKey, crsBytes } = await fetchProofKeys(relayer, deployment);
const context = { chainId: deployment.chainId, executor: deployment.executor, app, user, ty: 5 };
const list = await encrypt(publicKey, 7n, { crsBytes, context });
const input = await attestInput(relayer, { ...context, list });
if (!await verifyInput(pub, deployment.executor, context, input)) throw Error("Invalid input attestation");
// Pass input.handle and input.proof to the consuming contract.
```

Use type ID 0 for a boolean and 5 for an unsigned 64-bit bigint. The gateway verifies the TFHE knowledge proof against its own chain, executor, user, contract and type before it signs. The two-argument encryption API serves development deployments configured for legacy admission. A proof-enabled gateway refuses ordinary compact lists.
