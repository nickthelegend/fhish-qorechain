# Two-chain bridge

Lock native QOR in a source escrow and receive confidential tokens on the destination. The return trip burns the public bridge receipt after a threshold-settled withdrawal.

## Bind the route

Deploy BridgeEscrow on the source and BridgedQOR on the destination, each with the opposite chain ID and the hash of the bridge witness's ML-DSA-87 public key. Both endpoints require the pqcVerify precompile. Bind the peer addresses once. On the destination deploy an ERC-20 FhishToken converter for BridgedQOR with unit 1 and six decimals, then bind it with bindConverter. Register the recipient's seal key before delivering.

## Relay a finalized event

The witness reads a mined Outbound event through its own trusted source RPC, verifies its canonical block and finality, and signs the source chain, source endpoint, destination chain, destination endpoint, nonce, recipient and units. The destination verifies the signature and consumes the nonce once. The witness is trusted to attest source finality accurately. It uses a separate key from the KMS committee.

```js
import { relayBridge } from "./packages/node/src/usecases/bridge.mjs";

const lock = await escrow.write("lock", [recipient], 12n * 10n ** 12n);
await relayBridge({
  source: sourcePublicClient, destination: bridgeAddress, endpoint: bridged,
  tx: lock.transactionHash, witness, // { publicKey, sign(digest) }
});
```

The destination mints public bridge receipts directly into the converter's custody. For a return, the holder requests an encrypted unwrap, collects the settled ERC-20s, then calls returnToSource. Relay the finalized burn in the opposite direction. The source recipient calls collect to receive QOR. Cross-chain amounts, recipients and settlement timing are public. Balances and transfers inside the wrapper remain encrypted. The executable scenario uses local chain IDs 98001 and 98000.

[BridgeEscrow source](../../packages/contracts/src/usecases/BridgeEscrow.sol) · [BridgedQOR source](../../packages/contracts/src/usecases/BridgedQOR.sol)

## Verified routes

The Docker proof records deposits, destination issuance, redemption and the return payout on chains 98001 and 98000. The Diana report records both endpoint deployments on chain 9800. A live round trip requires a bound and funded peer on a second chain.

[Docker round trip](../proof/use-cases-docker.json) · [Diana deployment and peer status](../proof/diana-e2e.json)
