# Diana proposal 62

The Fhish deployer submitted **Store Fhish Native encrypted payment contracts on Diana** on December 1, 2026. Diana committed the submission at height **11,080,070** and verified the deployer's hybrid signature. Voting opened at 09:30:56 UTC and closes at **13:30:56 UTC on December 1**. [Live proposal and outcome](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62) · [Live tally](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62/tally)

## Message for Nick to post in Telegram or Discord

> Diana validators, please vote **YES on proposal 62** to store Fhish Native. It lets CosmWasm contracts process encrypted QOR payments with the TFHE keys and coprocessor Fhish uses for Solidity. In our private validator test, both VMs processed the same encrypted 1.5 QOR payment and produced the same balances.
>
> Proposal 62 opens the code-upload circuit breaker for the governance store, uploads one Wasm release, and restores the breaker in the same proposal. Anyone can instantiate the settlement, oracle and token roles after passage. The tested Wasm SHA-256 is `c5b880eab5a82013fef7282dfc9da2d1232e9bf46c90e5a302615f9f5c4a6f28`.
>
> Voting closes **December 1, 2026 at 13:30:56 UTC** on `qorechain-diana`. [Read proposal 62](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62) · [Review the validator receipts](https://github.com/nickthelegend/fhish-qorechain/blob/3c0a5b2a914ea6396401136ba37afdcf1b4deed1/docs/cosmos/qore-local.json)

## Submission receipt

| Item | Diana record |
| --- | --- |
| Proposer | `qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz` |
| Transaction | [717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62](https://explore.qore.network/tx/717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62) |
| Initial deposit | 10 QOR |
| Fee paid | 4.494851 QOR |
| Deployer balance immediately before / after | 37.468826 / 22.973975 QOR |
| SDK gas used | 23,050,901 |
| Voting parameters at submission | Four hours, 33.4% quorum, 50% yes threshold |

Choose **Testnet** in the explorer to view the submission. The transaction REST link opens Diana directly. The on-chain proposal messages match the JSON in the deployment guide. The uncompressed module is byte-identical to the 368,440-byte release exercised on the private validator. The accepted transaction contains a verified `pqc_hybrid_verify` event. [Transaction REST](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/717908338859D07F02E3ED4FD0072D6E358D506FE054762B3A77152053BC8B62) · [Public submission record](governance.json) · [Release and proposal bytes](DEPLOY.md) · [Diana parameters](https://api-testnet.qore.host/cosmos/gov/v1/params/voting)
