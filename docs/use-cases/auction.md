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

Anyone can settle each deposit once. The winner gets the lot and change, the seller gets the clearing price and each losing bidder gets their deposit back. If nobody wins, the lot returns to the seller. Even the payment auditor sees only the fixed deposit and refund for a losing bid. Publication of the winning index reveals the ordering implied by that outcome.

[SealedAuction source](../../packages/contracts/src/usecases/SealedAuction.sol)
