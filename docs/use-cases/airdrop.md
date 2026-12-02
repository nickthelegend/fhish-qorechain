# Private airdrop

A sponsor escrows an encrypted allocation for a named recipient, who can privately inspect and claim it once.

## Allocate and claim

Deploy PrivateAirdrop with the payment token from the sponsor wallet. Authorize the campaign to pull tokens. Each entry records the amount actually deposited. The sponsor must first grant operator rights or initialize an encrypted allowance. If the balance or that allowance is too small, the entry holds zero. A recipient can verify the allocation before claiming.

```js
await sponsor.token(cash).operator(drop, until);
await sponsor.airdrop(drop).allocate(recipientAddress, privateAllocation);
const h = await recipient.contract("PrivateAirdrop", drop).read("allocation", [recipientAddress]);
// After settlement
await recipient.decrypt(h);
await recipient.airdrop(drop).claim();
```

Each deployment is a single campaign. The sponsor assigns each address once. Claim status and eligibility are public. Amounts stay encrypted through settlement.

[PrivateAirdrop source](../../packages/contracts/src/usecases/PrivateAirdrop.sol)

[Diana scenario and receipts](../proof/diana-e2e.json#L897) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
