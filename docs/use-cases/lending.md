# Private lending

A borrower posts encrypted collateral and takes a loan from a funded pool. The lender publishes the required collateral units per unit of debt. Actual collateral, debt and health stay encrypted.

## Fund and borrow

Deploy PrivateLending with collateral token, loan token and a positive uint16 collateral requirement. The lender funds the pool with loan tokens. Borrowers authorize collateral deposits and authorize the loan token when repaying. A request above the collateral or available liquidity pays zero. Borrower debt is bounded so future price updates cannot overflow its encrypted collateral requirement.

```js
await lender.token(cash).send(pool, 40n);
await borrower.token(goods).operator(pool, until);
await borrower.lending(pool).deposit(20n);
await borrower.lending(pool).borrow(8n);
await borrower.token(cash).operator(pool, until);
await borrower.lending(pool).repay(2n);
await borrower.lending(pool).withdraw(4n);
const rc = await borrower.lending(pool).health();
const [h] = events(rc, "PrivateLending", pool, "Health");
// After settlement, these two private integers give the exact health factor.
const numerator = await borrower.decrypt(h.collateral);
const denominator = await borrower.decrypt(h.requiredCollateral);
```

## Price and liquidation

Collateral divided by required collateral is the health factor. A zero denominator means the position has no debt. At equality the loan is healthy. Anyone may call liquidate. FHE selects either zero or the pledged collateral and clears debt only for an unhealthy position. Seized collateral goes to the lender, who bears any shortfall. The lender controls the requirement and can redeem idle loan liquidity. This single-lender model has no third-party price feed or interest accrual.

```js
await lender.lending(pool).price(3);
await keeper.lending(pool).liquidate(borrowerAddress);
```

[PrivateLending source](../../packages/contracts/src/usecases/PrivateLending.sol)

[Diana scenario and receipts](../proof/diana-e2e.json#L981) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
