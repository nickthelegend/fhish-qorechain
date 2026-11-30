# Run the encrypted applications

With Node 22+, pnpm, Foundry and the Fhish engine installed, run this from the repository root.

```sh
scripts/examples-all.sh
```

The command packs the public packages, installs them into a disposable consumer, and compiles and tests each project there. It starts a local chain, a TFHE coprocessor and three decryption nodes, then runs each application with registered wallets. It reuses the local key ceremony or creates it on first use. On a fresh checkout, install the workspace with `pnpm install` and build the engine with `cargo build --manifest-path packages/engine/Cargo.toml --release --locked`. Set `FHISH_ENGINE` if the binary lives elsewhere.

Pass a project name to run just one, for example `scripts/examples-all.sh confidential-token`. Each project's README also gives the commands for an independent installation and an existing network.

| Project | What the script checks |
| --- | --- |
| [Confidential token](confidential-token/) | Mint, transfer, spend an encrypted allowance, authorize an auditor and wrap native value. |
| [Sealed-bid auction](sealed-bid-auction/) | Open a winner after the deadline and settle the lot and sale proceeds. |
| [Private payroll](private-payroll/) | Submit a payroll run and let the employee open their salary. |
| [Confidential swap](confidential-swap/) | Exchange two encrypted assets with a named taker. |
| [Private lending](private-lending/) | Open debt and collateral after an excessive borrow request. |
| [Encrypted voting](encrypted-voting/) | Submit a sealed ballot and open the public total after voting ends. |
| [Private airdrop](private-airdrop/) | Claim an allocation and reject a duplicate claim. |
| [Agent mandate](agent-mandate/) | Apply the owner’s encrypted budget, payment cap and payee limit. |
| [Credit score](credit-score/) | Publish the threshold verdict and privately open the numeric score. |
| [Private inheritance](private-inheritance/) | Fund escrow and release the bequest to the named heir at maturity. |
| [Salary band](salary-band/) | Check the inclusive upper bound and a value below the band. |

The release transcript records the application transactions and the decrypted values asserted by the scripts. [Consumer and example evidence](../docs/proof/consumer-install.json)
