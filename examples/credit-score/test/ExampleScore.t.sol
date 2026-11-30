// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleScore} from "src/ExampleScore.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";
import {externalEuint64} from "@fhish/solidity/FHE.sol";

contract ExampleScoreTest is ApplicationTest {
    function testRequiresAllModelFeatures() public {
        uint64[] memory w = new uint64[](1);
        ExampleScore a = new ExampleScore(ex, oracle, address(this), w, 0, 10);
        externalEuint64[] memory f = new externalEuint64[](0);
        bytes[] memory p = new bytes[](0);
        vm.expectRevert(abi.encodeWithSelector(ExampleScore.WrongFeatureCount.selector, 0, 1));
        a.submit(f, p);
    }
}
