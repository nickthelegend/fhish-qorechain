# Solidity static analysis · 1 December 2026

Slither compiled all 26 Solidity files under `packages/contracts/src` with the project’s solc 0.8.28, via-IR, optimizer and Cancun settings. It analyzed 27 contracts, libraries and interfaces with 101 detectors. Solhint parsed the same tree with all 18 security rules enabled. Every finding includes its original message, location and reviewed disposition. [Source hashes](scope.json) · [Slither findings](slither.json) · [Solhint findings](solhint.json) · [Security rule configuration](solhint.config.json)

| Tool | Reported | Review |
| --- | ---: | --- |
| Slither | 2 High, 43 Medium, 45 Low, 11 Informational, 1 Optimization | Both High reports concern ERC-20 balance snapshots in the guarded converter. The before/after difference is the accounting check. The immutable backing token must implement truthful balance reporting. |
| Solhint | 27 warnings | 22 constructor visibility warnings, two assembly sites, two low-level calls and one timestamp-based operator expiry. |

**Deployment and recovery limits.** Four immutable role inputs accept the zero address. On Diana, the settlement coprocessor, mandate owner and agent, and score lender all matched their expected nonzero addresses at the recorded block. A rejecting bond recipient can prevent a ruling payout. A failed withdrawal callback can leave a finalized receipt with an incomplete application payout. Rewinding settlement writes the full suffix of invalidated batches and can run out of gas. These risks remain in the reviewed source. [Diana role reads](diana-roles.json) · [Settlement](../../packages/contracts/src/FhishSettlement.sol) · [Oracle](../../packages/contracts/src/FhishDecryptionOracle.sol)

**Trust assumptions.** The reentrancy review follows calls through the configured executor, oracle and token implementations. Substituting a different contract or backing asset changes that boundary. The source tests exercise payout gates, transfer and withdrawal accounting, duplicate delivery signers, expired operators, and authorization in the example markets. The analyzer results cover the compiled Solidity. They do not certify the cryptography, chain precompiles, frontend, off-chain workers or EXTCODE behavior of arbitrary tokens. [Token tests](../../packages/contracts/test/usecases/Token.t.sol) · [Accounting tests](../../packages/contracts/test/production/Accounting.t.sol) · [Example application tests](../../packages/contracts/test/usecases/Apps.t.sol)

## Reproduce

Run from the repository root with Foundry and solc 0.8.28 available. The temporary directory keeps the tool installs and build products outside the checkout. Slither exits nonzero when it reports findings. Its JSON records compilation success independently of the exit status. The committed Slither report retains the detector ID, severity, confidence and full description for all results, with review notes. Solhint retains each diagnostic and its review.

```sh
review=$(mktemp -d)
mkdir "$review/contracts"
cp -R packages/contracts/src packages/contracts/foundry.toml "$review/contracts/"
cp docs/audit/solhint.config.json "$review/"
PIPX_HOME="$review/pipx" PIPX_BIN_DIR="$review/bin" pipx install slither-analyzer==0.11.5
npm install --prefix "$review/linter" --no-audit --no-fund solhint@6.2.5
scripts/privacy/locked.sh sh -c 'cd "$1/contracts" && "$1/bin/slither" . --compile-force-framework foundry --json "$1/slither-raw.json"' _ "$review"
(cd "$review/contracts" && "$review/linter/node_modules/.bin/solhint" --config "$review/solhint.config.json" --formatter json 'src/**/*.sol' > "$review/solhint-raw.json")
```

These are locally run open-source analyzers. QCAI stages have their own authentication requirements. [Slither](https://github.com/crytic/slither) · [Solhint](https://github.com/protofire/solhint)
