// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE} from "./FHE.sol";
import {FhishExecutor} from "./FhishExecutor.sol";
import {FhishDecryptionOracle} from "./FhishDecryptionOracle.sol";

/// Base for contracts that compute on encrypted data: wires the FHE library to the executor and keeps the oracle.
abstract contract FhishApp {
    FhishDecryptionOracle public immutable oracle;

    error OnlyOracle();

    constructor(FhishExecutor executor_, FhishDecryptionOracle oracle_) {
        FHE.setExecutor(address(executor_));
        oracle = oracle_;
    }

    modifier onlyOracle() {
        if (msg.sender != address(oracle)) revert OnlyOracle();
        _;
    }

    function fhishExecutor() external view returns (address) {
        return address(FHE.executor());
    }
}
