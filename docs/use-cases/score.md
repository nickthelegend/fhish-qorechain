# Salary band and credit check

An applicant submits encrypted earnings or credit features. SalaryBandScore extends EncryptedScore with a closed salary interval. The committee publishes one decision bit per submission.

## Submit an application

Configure the weighted model, bias, threshold and salary band at deployment. The lower and upper salary bounds are both inclusive. The credit calculation uses the inherited unsigned 64-bit model, so choose feature and weight ranges that keep the weighted sum representable. Applicants supply their own inputs. A decision checks the submitted numbers and requires separate provenance to serve as a verified income credential.

```js
const checks = applicant.score(scoreAddress);
await checks.band(salary);
await checks.credit([incomeBand, repaymentHistory, savingsBand]);
const contract = applicant.contract("SalaryBandScore", scoreAddress);
const id = await contract.read("latest", [applicantAddress]);
const application = await contract.read("applications", [id]);
if (application[3]) console.log(application[4]); // settled decision
```

Each request has its own application record. The applicant can open the score or salary handle. Observers see the public model and decision. Repeated applications can reveal information through their published decisions.

[SalaryBandScore source](../../packages/contracts/src/usecases/SalaryBandScore.sol) · [EncryptedScore source](../../packages/contracts/src/examples/EncryptedScore.sol)

[Diana scenario and receipts](../proof/diana-e2e.json#L763) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
