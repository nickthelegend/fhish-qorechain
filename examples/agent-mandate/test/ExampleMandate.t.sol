// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleMandate} from "src/ExampleMandate.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";
import {externalEuint64} from "@fhish/solidity/FHE.sol";

contract ExampleMandateTest is ApplicationTest {
    function testAgentCannotSetLimits() public {
        ExampleMandate a = new ExampleMandate(asset(), address(123));
        vm.prank(address(123));
        vm.expectRevert(bytes("owner only"));
        a.configure(TokenApp.Input(externalEuint64.wrap(0), ""), TokenApp.Input(externalEuint64.wrap(0), ""));
    }
}
