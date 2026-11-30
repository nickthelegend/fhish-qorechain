// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleLending} from "src/ExampleLending.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";

contract ExampleLendingTest is ApplicationTest {
    function testRejectsZeroCollateralRatio() public {
        ExampleLending a = new ExampleLending(asset(), asset(), 2);
        vm.expectRevert(bytes("lender or ratio"));
        a.setRequirement(0);
        a.setRequirement(3);
        require(a.requirement() == 3);
    }
}
