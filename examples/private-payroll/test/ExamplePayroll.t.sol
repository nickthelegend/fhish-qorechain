// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExamplePayroll} from "src/ExamplePayroll.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

contract ExamplePayrollTest is ApplicationTest {
    function testEmptyPayrollDoesNotConsumeRun() public {
        ExamplePayroll a = new ExamplePayroll(asset());
        address[] memory employees = new address[](0);
        TokenApp.Input[] memory salaries = new TokenApp.Input[](0);
        vm.expectRevert(bytes("invalid pay run"));
        a.pay(bytes32(0), employees, salaries);
        require(!a.processed(address(this), bytes32(0)));
    }
}
