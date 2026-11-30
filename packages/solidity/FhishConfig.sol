// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE} from "./FHE.sol";

/// Select the deployed FHE stack at construction. Use explicit addresses for a custom devchain.
library FhishConfig {
    struct Network { address executor; address oracle; }
    error UnconfiguredNetwork(uint256 chainId);
    error MissingRuntime(address target);

    function diana() internal pure returns (Network memory) {
        return Network(0x837f8277C539211AB45316381C61dC2F372A4B76, 0x02e87d3209D935260d02701a1F1809AE9c0dfAe5);
    }

    function devchain() internal pure returns (Network memory) {
        return Network(0x5FbDB2315678afecb367f032d93F642f64180aa3, 0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9);
    }

    /// Set this configuration after a verified mainnet deployment.
    function mainnet() internal view returns (Network memory) { revert UnconfiguredNetwork(block.chainid); }

    function current() internal view returns (Network memory) {
        if (block.chainid == 9800) return diana();
        if (block.chainid == 98000) return devchain();
        return mainnet();
    }

    function configure(Network memory network) internal {
        if (network.executor.code.length == 0) revert MissingRuntime(network.executor);
        if (network.oracle.code.length == 0) revert MissingRuntime(network.oracle);
        FHE.setExecutor(network.executor);
    }
}
