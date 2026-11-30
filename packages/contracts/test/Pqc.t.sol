// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {PQC} from "../src/lib/PQC.sol";
import {Pqc} from "./utils/PqcHarness.sol";

contract PqcCaller {
    function verifyDigest(bytes memory pk, bytes memory sig, bytes32 d) external view returns (bool) {
        return PQC.verifyDigest(pk, sig, d);
    }
}

contract PqcTest is Test {
    PqcCaller c;

    function setUp() public {
        c = new PqcCaller();
    }

    function test_failsLoudlyWhenThePrecompileIsNotActive() public {
        // No code at 0x…0a01 here: like an inactive QoreChain precompile it returns empty data, and we must revert.
        bytes memory pk = new bytes(2592);
        bytes memory sig = new bytes(4627);
        vm.expectRevert(abi.encodeWithSelector(PQC.PqcPrecompileNotActive.selector, PQC.VERIFY));
        c.verifyDigest(pk, sig, bytes32(uint256(1)));
    }

    function test_realMlDsa87AcceptsAndRejects() public {
        Pqc.install();
        bytes32 d = keccak256("fhish");
        bytes memory pk = Pqc.pk(7);
        bytes memory sig = Pqc.sign(7, d);
        assertEq(pk.length, 2592);
        assertEq(sig.length, 4627);
        assertTrue(c.verifyDigest(pk, sig, d));
        assertFalse(c.verifyDigest(pk, sig, keccak256("fhisH")));
        assertFalse(c.verifyDigest(Pqc.pk(8), sig, d));
    }

    function test_wrongLengthsAreNotValidSignatures() public {
        Pqc.install();
        assertFalse(c.verifyDigest(new bytes(100), new bytes(4627), bytes32(0)));
    }
}
