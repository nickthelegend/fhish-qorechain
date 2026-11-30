# Private lending

Borrow against encrypted collateral and check that borrowing beyond the limit releases zero additional units. The contract is in `src/ExampleLending.sol`.

The borrower deposits 10 collateral units and borrows 4 against a 2-to-1 requirement. A further request for 2 exceeds the limit. The borrower opens a debt of 4 and a wallet balance of 4.

From this project, set `PACKS` to the absolute release tarball directory and run the commands below. After npm publication, `npm install` installs the same dependencies by name.

```sh
npm install "$PACKS"/fhish-sdk-0.1.0.tgz "$PACKS"/fhish-solidity-0.1.0.tgz
forge test
npm start
```

Set `FHISH_NETWORK` to `devchain` or `diana`, `FHISH_RPC` to the RPC URL, `FHISH_RELAYER` to the trusted input gateway and `FHISH_NODES` to the comma-separated committee URLs. Supply two funded accounts through `FHISH_KEY_A` and `FHISH_KEY_B`. Point `FHISH_SEAL_FILE_A` and `FHISH_SEAL_FILE_B` at their private hexadecimal QoreSeal seeds previously bound in SealKeyRegistry. On Diana, authorize creation and application calls in your wallet windows. On a devchain, mine blocks during settlement. The repository command `scripts/examples-all.sh` supplies a fresh local network and registered wallets.
