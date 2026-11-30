// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {ConfidentialQOR} from "../../src/examples/ConfidentialQOR.sol";
import {AccountingHandler} from "./Accounting.t.sol";

contract CapacityTest is Test {
    function testAggregateWrapCapacityIsRepresentableAfterConsolidation() public {
        vm.skip(
            !vm.envExists("FHISH_FFI_SOCKET"), "run scripts/load/production.sh foundry for real TFHE and ML-DSA FFI"
        );
        AccountingHandler fixture = new AccountingHandler();
        ConfidentialQOR token = fixture.token();
        uint256 unit = token.UNIT();
        uint256 capacity = uint256(type(uint64).max) * unit;
        uint256 rest = capacity - token.wrappedWei();
        vm.deal(address(this), rest + unit);
        token.wrap{value: rest}();
        assertEq(token.wrappedWei(), capacity);
        vm.expectRevert(ConfidentialQOR.BadAmount.selector);
        token.wrap{value: unit}();
        assertEq(address(token).balance, capacity);
    }
}
