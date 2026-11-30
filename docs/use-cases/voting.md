# Encrypted voting

Secret Tally is the full voting application. Each address casts one encrypted yes/no ballot before a closing block. Anyone can request settlement of the final yes count.

## Cast and tally

Deploy SecretTally with the executor, oracle and a future closing block. The helper encrypts a boolean and binds the attestation to the voter and this poll. The contract adds a selected zero or one to its private running total.

```js
await voter.voting(poll).vote(true);
// At or after the closing block
await keeper.voting(poll).close();
// After threshold settlement
const count = await keeper.contract("SecretTally", poll).read("yesVotes");
```

Open the full Build Secret Tally tutorial at /docs/#secret-tally on the running dashboard. The participation list is public. Each ballot and every intermediate count stay private. A poll with few voters or unanimous results can reveal individual preferences by inference. Enforcing one person per address would require an eligibility system.

[Secret Tally application and walkthrough](../../packages/dashboard/src/docs/guide.js) · [SecretTally source](../../packages/contracts/src/examples/SecretTally.sol)
