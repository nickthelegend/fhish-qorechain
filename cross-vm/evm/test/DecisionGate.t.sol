// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {DecisionGate, IScore} from "src/DecisionGate.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";
import {EncryptedScore} from "@fhish/solidity/examples/EncryptedScore.sol";

contract DecisionGateTest is ApplicationTest {
    function testUnsettledApplicationCannotRecordOrRelease() public {
        uint64[] memory weights = new uint64[](1);
        weights[0] = 3;
        EncryptedScore model = new EncryptedScore(ex, oracle, address(this), weights, 2, 20);
        DecisionGate gate = new DecisionGate(IScore(address(model)), 1, address(this), "native-target");
        vm.expectRevert(bytes("encrypted check did not pass"));
        gate.record();
        vm.expectRevert(bytes("encrypted check did not pass"));
        gate.release();
        require(!gate.recorded() && !gate.released());
    }

    function testRequiresDeployedModel() public {
        vm.expectRevert(bytes("grant configuration"));
        new DecisionGate(IScore(address(0)), 1, address(this), "native-target");
    }
}
