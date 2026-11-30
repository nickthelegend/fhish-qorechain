// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleSwap} from "src/ExampleSwap.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";

contract ExampleSwapTest is ApplicationTest {
    function testRejectsIdenticalAssets() public {
        FhishToken t = asset();
        vm.expectRevert(bytes("incompatible pair"));
        new ExampleSwap(t, t);
    }
}
