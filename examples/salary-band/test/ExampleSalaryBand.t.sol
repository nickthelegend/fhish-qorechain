// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleSalaryBand} from "src/ExampleSalaryBand.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";

contract ExampleSalaryBandTest is ApplicationTest {
    function testRejectsReversedBounds() public {
        uint64[] memory w = new uint64[](0);
        vm.expectRevert(bytes("invalid band"));
        new ExampleSalaryBand(ex, oracle, address(this), w, 0, 0, 51, 50);
    }
}
