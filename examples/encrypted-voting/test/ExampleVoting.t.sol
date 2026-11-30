// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleVoting} from "src/ExampleVoting.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";

contract ExampleVotingTest is ApplicationTest {
    function testRequestsOneClosingTotal() public {
        ExampleVoting a = new ExampleVoting(ex, oracle, block.number + 5);
        vm.expectRevert(bytes("poll open or already requested"));
        a.close();
        vm.roll(block.number + 5);
        a.close();
        require(a.requested());
        vm.expectRevert(bytes("poll open or already requested"));
        a.close();
    }
}
