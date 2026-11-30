// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleAirdrop} from "src/ExampleAirdrop.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";

contract ExampleAirdropTest is ApplicationTest {
    function testUnallocatedClaimFails() public {
        ExampleAirdrop a = new ExampleAirdrop(asset());
        vm.expectRevert(bytes("no claim"));
        a.claim();
        require(!a.claimed(address(this)));
    }
}
