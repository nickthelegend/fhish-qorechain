# Private payroll

Pay an employee from an authorized payroll run and privately verify the deposited salary. The contract is in `src/ExamplePayroll.sol`.

A payer with 20 units authorizes payroll and submits an encrypted salary of 9 under a unique run ID. Payroll marks the run processed and the employee privately opens the 9-unit deposit.

From this project, set `PACKS` to the absolute release tarball directory and run the commands below. After npm publication, `npm install` installs the same dependencies by name.

```sh
npm install "$PACKS"/fhish-sdk-0.1.0.tgz "$PACKS"/fhish-solidity-0.1.0.tgz
forge test
npm start
```

Set `FHISH_NETWORK` to `devchain` or `diana`, `FHISH_RPC` to the RPC URL, `FHISH_RELAYER` to the trusted input gateway and `FHISH_NODES` to the comma-separated committee URLs. Supply two funded accounts through `FHISH_KEY_A` and `FHISH_KEY_B`. Point `FHISH_SEAL_FILE_A` and `FHISH_SEAL_FILE_B` at their private hexadecimal QoreSeal seeds previously bound in SealKeyRegistry. On Diana, authorize creation and application calls in your wallet windows. On a devchain, mine blocks during settlement. The repository command `scripts/examples-all.sh` supplies a fresh local network and registered wallets.
