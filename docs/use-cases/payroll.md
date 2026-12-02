# Private payroll

Pay a team in one transaction and give the auditor a signed record of an individual payment without publishing salaries.

## Run payroll

Deploy PrivatePayroll with the salary token. The employer authorizes that contract to pull the batch from their wallet. Choose a unique bytes32 run ID per employer. Each salary has its own wallet- and payroll-bound input attestation.

```js
import { keccak256, stringToHex } from "viem";
import { events } from "./packages/node/src/usecases/index.mjs";

await employer.token(cash).operator(payroll, until);
const run = keccak256(stringToHex("2026-12-team-a"));
const rc = await employer.payroll(payroll).pay(run, [
  { employee: alice, salary: firstSalary },
  { employee: bob, salary: secondSalary },
]);
const [slip] = events(rc, "PrivatePayroll", payroll, "Payslip");
// After the batch is final
const delivery = await auditor.token(cash).auditMovement(slip.paid);
```

For a large payroll, split it into transactions within the chain's gas limit and use a distinct run ID per batch. Each payslip points to the amount actually moved. An underfunded line moves zero. A repeated run ID reverts. The auditor can open a payslip under the token's current policy. Employees can open their own payment handles through the KMS. After the auditor confirms delivery, the on-chain receipt commits the signed envelope hashes. The payslip and confirmation contain no salary field.

[PrivatePayroll source](../../packages/contracts/src/usecases/PrivatePayroll.sol)

[Diana scenario and receipts](../proof/diana-e2e.json#L704) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
