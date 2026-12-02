# Sealed-bid auction

A seller escrows a confidential lot. Each bidder locks the same deposit and submits a separate encrypted price. Only the winning bidder index is opened at close.

## Bidding and settlement

Deploy SealedAuction with payment token, lot token, fixed deposit and closing block. The seller authorizes the lot transfer and lists its size. Bidders authorize the payment token before bidding. A bid above the actual deposit, a zero bid or an unfunded lot cannot win. FHE.max tracks the highest price and an encrypted selection retains the earliest positive bid on a tie.

```js
await seller.token(goods).operator(auction, until);
await seller.auction(auction).list(5n);
await bidder.token(cash).operator(auction, until);
await bidder.auction(auction).bid(privatePrice);
// At the closing block
await keeper.auction(auction).close();
// After the oracle settles the winner index
await keeper.auction(auction).settle(bidderAddress);
await keeper.auction(auction).collectLot();
```

Anyone can settle each deposit once. The winner gets the lot and change, the seller gets the clearing price and each losing bidder gets their deposit back. If nobody wins, the lot returns to the seller. For a funded losing bidder, the token movement audit shows the fixed deposit and refund. The bid itself has a separate handle. Publication of the winning index reveals the ordering implied by that outcome.

[SealedAuction source](../../packages/contracts/src/usecases/SealedAuction.sol)

## Live on Diana

The console's [Auction tab](https://fhish-qorechain.vercel.app/#/auction) runs a sponsored round without a wallet. Two demo bidders run by the service compete with a bid sealed in your browser. In round 1 nodes 0 and 2 revealed demo bidder 2 as the winner, and the visitor opened a full refund. [Bid](https://explore.qore.network/tx/0x2c6c3e2db9f617f87e9e7cd418fd1ecc13846a44575b30b7c1ce34c807411cc5?network=testnet) · [Committee reveal](https://explore.qore.network/tx/0x5b96aab19ce43eeb74d4c602b14c5c823498e79c389706e5f5f0ca9a1f6b58f3?network=testnet) · [Claims](../CLAIMS.md#sponsored-auction-and-trade-tabs)

[Diana scenario and receipts](../proof/diana-e2e.json#L811) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
