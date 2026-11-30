// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleAuction} from "src/ExampleAuction.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";

contract ExampleAuctionTest is ApplicationTest {
    function testCannotCloseBeforeDeadline() public {
        ExampleAuction a = new ExampleAuction(asset(), asset(), 10, block.number + 20);
        vm.expectRevert(bytes("cannot close"));
        a.close();
        require(!a.requested());
    }
}
