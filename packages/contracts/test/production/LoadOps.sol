// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;
import {FhishExecutor} from "../../src/FhishExecutor.sol";

/// Exercise settlement calldata and Merkle costs without storing thousands of redundant ciphertext files.
contract LoadOps {
    function record(FhishExecutor executor, uint16 count) external {
        for (uint256 i; i < count; ++i) {
            executor.trivialEncrypt(1, 0);
        }
    }
}
