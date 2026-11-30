// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {PrivateInheritance} from "src/PrivateInheritance.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";

contract PrivateInheritanceTest is ApplicationTest {
    function testHeirCannotClaimEarly() public {
        PrivateInheritance a = new PrivateInheritance(asset(), address(123), block.number + 5);
        vm.prank(address(123));
        vm.expectRevert(bytes("cannot claim"));
        a.claim();
        require(!a.claimed());
    }
}
