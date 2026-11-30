# Private airdrop

A sponsor escrows an encrypted allocation for a named recipient, who can privately inspect and claim it once.

## Allocate and claim

Deploy PrivateAirdrop with the payment token from the sponsor wallet. Authorize the campaign to pull tokens. Each entry records the amount actually deposited. If the sponsor lacks funds or sufficient allowance, the entry holds zero. A recipient can verify the allocation before claiming.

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
