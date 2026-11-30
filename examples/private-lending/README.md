# Private lending

Borrow against encrypted collateral and check that borrowing beyond the limit releases zero additional units. The contract is in `src/ExampleLending.sol`.

Run `npm install`, `forge test`, then `npm start` from this project. Before npm publication install the packed @fhish/sdk and @fhish/solidity tarballs in the same command. The script deploys fresh contracts and asserts the result.

Set `FHISH_NETWORK` to `devchain` or `diana`, `FHISH_RPC` to the RPC URL, `FHISH_RELAYER` to the trusted input gateway and `FHISH_NODES` to the comma-separated committee URLs. Supply two funded accounts through `FHISH_KEY_A` and `FHISH_KEY_B`. Point `FHISH_SEAL_FILE_A` and `FHISH_SEAL_FILE_B` at their private hexadecimal QoreSeal seeds previously bound in SealKeyRegistry. On Diana, authorize creation and application calls in your wallet windows. On a devchain, mine blocks during settlement. The repository command `scripts/examples-all.sh` supplies a fresh local network and registered wallets.
