# Fhenix confidential token

The suite builds Fhenix's FHERC20_Harness and MockFHERC20Vault directly from the pinned Git objects. The harness exposes the upstream token's internal mint and burn for testing. Its confidential transfers use FHE.asEuint64 and its vault passes encrypted amounts between contracts using single-use shares. [Build](../compat/compile.mjs) · [Comparison](../../docs/COMPAT.md)
