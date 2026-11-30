# Double a private number

Run `npm install` and `forge build`. Open a Diana EVM creation window and use a funded Foundry keystore to deploy:

```sh
forge create src/Double.sol:Double --rpc-url https://evm-testnet.qore.host --account diana --broadcast
```

Set VITE_APP_ADDRESS to the deployed contract and VITE_RELAYER to the trusted Diana gateway URL in .env.local. Run `npm run dev`, connect an EVM wallet on chain 9800 with a window covering Double, and enter an integer. The page displays your output handle after mining. Use @fhish/sdk userDecrypt with your registered QoreSeal keypair and the committee node URLs to open it. Unsigned multiplication wraps at 64 bits.

Serve the built site over HTTPS with Cross-Origin-Opener-Policy set to same-origin and Cross-Origin-Embedder-Policy set to require-corp. The included Vite development and preview servers send both headers for TFHE's shared WebAssembly memory. The relayer must allow browser requests from your origin.
