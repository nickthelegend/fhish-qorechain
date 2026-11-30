// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishBase} from "../utils/FhishBase.sol";
import {Pqc} from "../utils/PqcHarness.sol";
import {FhishToken} from "../../src/usecases/FhishToken.sol";
import {TokenApp} from "../../src/usecases/TokenApp.sol";
import {externalEuint64} from "../../src/FHE.sol";

abstract contract UseCaseBase is FhishBase {
    FhishToken cash;

    function setUp() public virtual override {
        super.setUp();
        cash = new FhishToken(executor, oracle, FhishToken.Mode.Standalone, address(0), 1, 6, "Cash", "C");
    }

    function input(address app, address sender, string memory label) internal returns (TokenApp.Input memory) {
        (bytes32 h, bytes memory proof) = _input(app, sender, keccak256(bytes(label)), 5);
        return TokenApp.Input(externalEuint64.wrap(h), proof);
    }

    function register(address who) internal {
        string[] memory cmd = new string[](2);
        cmd[0] = "node";
        cmd[1] = "test/usecases/seal-key.mjs";
        bytes memory keys = vm.ffi(cmd);
        assertEq(keys.length, 1600);
        bytes32 x;
        assembly ("memory-safe") {
            x := mload(add(keys, 1600))
            mstore(keys, 1568)
        }
        bytes memory sig = Pqc.sign(NODE0, sealKeys.bindingDigest(who, keccak256(keys), x));
        vm.prank(who);
        sealKeys.register(keys, x, nodePk[0], sig);
    }
}
