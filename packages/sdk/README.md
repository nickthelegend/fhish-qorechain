# @fhish/sdk

Encrypt a private value on the user's device, submit its attested handle to a Solidity contract, and open a result for an authorized wallet. Install `npm install @fhish/sdk @fhish/solidity viem`. Node 22+ loads node-tfhe. Browser bundlers select tfhe and initialize its WASM on first encryption. With Vite, exclude tfhe from dependency prebundling.

```js
import { encrypt, fetchPublicKey, attestInput, verifyInput, viemClients, userDecrypt } from "@fhish/sdk";
import { networks } from "@fhish/solidity";
const deployment = networks.diana;
const { pub, wallet } = viemClients({ chainId: 9800, account });
const input = { ty: 5, app, user: account.address };
const list = await encrypt(await fetchPublicKey(relayer), 21n);
const attestation = await attestInput(relayer, { ...input, list });
if (!await verifyInput(pub, deployment.executor, input, attestation)) throw Error("Invalid attestation");
// Send attestation.handle and attestation.proof to your application, then read its output handle.
const { value } = await userDecrypt({ pub, wallet, deployment, relayer, nodeUrls, sealKeys, handle });
```

Supply the operator's trusted relayer URL for the public encryption key and the URLs of the three decryption nodes. Supply an unlocked viem account, or pass the address and an EIP-1193 provider to viemClients. Open a Diana EVM window covering the application, registry and oracle. Boolean input uses ty 0 and a boolean. Unsigned 64-bit input uses ty 5 and a bigint.

Keep the recipient's QoreSeal keypair in their wallet. Before the first private read, call generateSealKeys and registerSealKey with the account's chain-registered ML-DSA-87 public key and signing callback. Persist the keypair securely across sessions. To open a request made by an app for its auditor, call openDelivery with the transaction receipt. Both paths verify final settlement, committee identity, envelope signatures, recipient binding and overlapping key shares before combining results.

Browser hosting needs a secure context with Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp for TFHE's shared WebAssembly memory. The create-fhish-app starter configures these headers for Vite development and preview.
