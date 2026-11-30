# Agent spend mandate

Give an agent permission to pay approved recipients from a funded contract. Three encrypted limits constrain the agent's authority.

## Configure the budget

Deploy MultiLimitMandate with the token and agent address from the owner wallet. The owner funds it, sets the remaining total and per-payment maximum, then sets each payee's cumulative limit. Reconfiguration replaces the corresponding budget. The owner can reclaim unused funding.

```js
await owner.token(cash).send(mandate, 18n);
await owner.mandate(mandate).configure(8n, 6n);
await owner.mandate(mandate).setPayee(recipient, 7n);
await agent.mandate(mandate).pay(recipient, 4n);
const left = await owner.contract("MultiLimitMandate", mandate).read("remaining");
// After settlement
await owner.decrypt(left);
```

A payment must fit all three limits and the contract's funded balance. Only the actual payment reduces the budgets. Over-limit attempts execute a zero transfer with the same public call shape. The owner holds the read permissions. An agent colluding with a payee could infer limits from that payee's receipts.

[MultiLimitMandate source](../../packages/contracts/src/usecases/MultiLimitMandate.sol) · [Original SpendMandate](../../packages/contracts/src/examples/SpendMandate.sol)
