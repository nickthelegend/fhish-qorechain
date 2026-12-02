# Confidential OTC swap

Two named counterparties settle an encrypted fixed-price trade in two confidential tokens on the same Fhish executor and oracle.

## Offer, inspect and fill

The maker authorizes the base token, then escrows the offered quantity and names a taker. The taker can privately inspect the actual escrow and price from the order before authorizing the quote token. Read the order ID from the Offered event.

```js
await maker.token(base).operator(otc, until);
const rc = await maker.otc(otc).offer(takerAddress, 15n, 3n);
const [order] = events(rc, "ConfidentialOTC", otc, "Offered");
const terms = await taker.contract("ConfidentialOTC", otc).read("orders", [order.id]);
// After settlement, open both terms to this taker's registered seal key.
await taker.decrypt(terms[2]);
await taker.decrypt(terms[3]);
await taker.token(quote).approve(otc, 3n);
await taker.otc(otc).fill(order.id);
```

A fill charges the exact quote or zero. The base leg moves only when the quote leg matches. A failed attempt leaves the escrow available for a retry, and the maker can cancel and recover the remaining lot. Both asset movements occur within the same EVM transaction.

[ConfidentialOTC source](../../packages/contracts/src/usecases/ConfidentialOTC.sol)

## Live on Diana

The console's [Trade tab](https://fhish-qorechain.vercel.app/#/trade) offers part of a sponsored 0.01 test QOR to a demo taker with a sealed 25 Cash limit. Order 1 filled at block 11,134,102, and the visitor opened both balances. [Order](https://explore.qore.network/tx/0xdccabf3bf243e5e6eab20267121e62769fdb11cf793bf0bbed2a4a985ff7973a?network=testnet) · [Fill](https://explore.qore.network/tx/0xf473fc92e8b672c8d828d6f6c76f84c493d69c6a1b86b50331daeb905fbf6b75?network=testnet) · [Claims](../CLAIMS.md#sponsored-auction-and-trade-tabs)

[Diana scenario and receipts](../proof/diana-e2e.json#L865) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
