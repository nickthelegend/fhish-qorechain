# OpenZeppelin ERC7984

The compatibility build uses OpenZeppelin's ERC7984MintableBurnable directly. CompatWrapper supplies constructor arguments to the upstream abstract ERC7984ERC20Wrapper. ExampleAsset supplies six-decimal ERC20 units for the wrap and unwrap scenario. [Constructor](Wrapper.sol) · [Build](../compat/compile.mjs) · [Comparison](../../docs/COMPAT.md)

Run `scripts/privacy/locked.sh node examples/oz-erc7984/deploy-diana.mjs --verify` after installing the compatibility compiler and fetching the upstream sources. It checks the creation transactions, runtime bytecode, immutable addresses and manifest records through Diana's public RPC and receipt API. [Compiler setup](../../TESTING.md#compat)
