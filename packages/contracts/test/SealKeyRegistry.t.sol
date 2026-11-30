// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Pqc, PqcKeyStatusHarness} from "./utils/PqcHarness.sol";
import {SealKeyRegistry} from "../src/SealKeyRegistry.sol";
import {FhishDecryptionOracle} from "../src/FhishDecryptionOracle.sol";

contract SealKeyRegistryTest is Test {
    address alice = makeAddr("alice");
    bytes kem = new bytes(1568);
    bytes32 x = keccak256("x25519 public key");

    function setUp() public {
        Pqc.install();
        kem[0] = 0x01;
    }

    function _bind(SealKeyRegistry r, uint256 seed, address who) internal returns (bytes memory pk, bytes memory sig) {
        pk = Pqc.pk(seed);
        sig = Pqc.sign(seed, r.bindingDigest(who, keccak256(kem), x));
    }

    function test_registersAKemKeyBoundByAnMlDsaSignature() public {
        SealKeyRegistry r = new SealKeyRegistry(false);
        (bytes memory pk, bytes memory sig) = _bind(r, 11, alice);
        vm.prank(alice);
        r.register(kem, x, pk, sig);
        assertEq(r.kemKeyHash(alice), keccak256(kem));
    }

    function test_aBindingSignedForSomeoneElseIsRejected() public {
        SealKeyRegistry r = new SealKeyRegistry(false);
        (bytes memory pk, bytes memory sig) = _bind(r, 11, makeAddr("mallory"));
        vm.prank(alice);
        vm.expectRevert(SealKeyRegistry.BadBinding.selector);
        r.register(kem, x, pk, sig);
        vm.prank(alice);
        vm.expectRevert(SealKeyRegistry.BadKeyLength.selector);
        r.register(new bytes(32), x, pk, sig);
    }

    function test_onQoreChainTheKeyMustBeTheAccountsRegisteredPqcKey() public {
        SealKeyRegistry r = new SealKeyRegistry(true);
        (bytes memory pk, bytes memory sig) = _bind(r, 11, alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SealKeyRegistry.NotTheChainKey.selector, alice));
        r.register(kem, x, pk, sig);
        PqcKeyStatusHarness(0x0000000000000000000000000000000000000a02).set(alice, Pqc.pk(12)); // a different key
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SealKeyRegistry.NotTheChainKey.selector, alice));
        r.register(kem, x, pk, sig);
        PqcKeyStatusHarness(0x0000000000000000000000000000000000000a02).set(alice, pk);
        vm.prank(alice);
        r.register(kem, x, pk, sig);
        assertEq(r.kemKeyHash(alice), keccak256(kem));
    }
}
