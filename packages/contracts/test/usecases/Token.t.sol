// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {UseCaseBase} from "./UseCaseBase.sol";
import {TokenApp} from "../../src/usecases/TokenApp.sol";
import {FhishToken} from "../../src/usecases/FhishToken.sol";
import {FhishDecryptionOracle} from "../../src/FhishDecryptionOracle.sol";
import {FhishExecutor} from "../../src/FhishExecutor.sol";
import {Pqc} from "../utils/PqcHarness.sol";
import {FHE, externalEuint64, euint64} from "../../src/FHE.sol";

contract TokenTest is UseCaseBase {
    function testAttestedIssueRegistrationAndTypedInput() public {
        TokenApp.Input memory i = input(address(cash), address(this), "issue");
        vm.expectRevert("register seal key");
        cash.privateMint(alice, i.handle, i.proof);
        register(alice);
        cash.privateMint(alice, i.handle, i.proof);
        assertTrue(executor.isAllowed(FHE.toBytes32(cash.confidentialBalanceOf(alice)), alice));
        vm.prank(alice);
        vm.expectRevert("issuer only");
        cash.privateMint(alice, i.handle, i.proof);
        (bytes32 h, bytes memory proof) = _input(address(cash), alice, keccak256("bool"), 0);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FhishExecutor.WrongType.selector, h, uint8(5)));
        cash.approve(bob, externalEuint64.wrap(h), proof);
    }

    function testOperatorExpiryAndCallerOwnershipOfComposedAmount() public {
        register(alice);
        TokenApp.Input memory i = input(address(cash), address(this), "issue");
        cash.privateMint(alice, i.handle, i.proof);
        euint64 privateBalance = cash.confidentialBalanceOf(alice);
        vm.prank(bob);
        vm.expectRevert("amount ACL");
        cash.confidentialTransfer(address(this), privateBalance);
        vm.prank(alice);
        cash.setOperator(bob, uint48(block.timestamp + 10));
        assertTrue(cash.isOperator(alice, bob));
        vm.warp(block.timestamp + 10);
        assertFalse(cash.isOperator(alice, bob));
        i = input(address(cash), bob, "delegated");
        vm.prank(bob);
        vm.expectRevert("no authorization");
        cash.confidentialTransferFrom(alice, address(this), i.handle, i.proof);
    }

    function testSingleReadAndDeliveryRequireMatchingRequestAndDistinctNodes() public {
        register(bob);
        cash.setAuditor(bob);
        vm.prank(bob);
        uint256 id = cash.requestBalanceView(alice);
        assertTrue(oracle.userRequestCommitment(id) != 0);
        cash.setAuditor(address(0));
        vm.prank(bob);
        vm.expectRevert("no view grant");
        cash.requestBalanceView(alice);
        FhishDecryptionOracle.EnvelopeSignature[] memory sigs = new FhishDecryptionOracle.EnvelopeSignature[](2);
        for (uint8 n; n < 2; ++n) {
            bytes32 h = keccak256(abi.encode("envelope", n));
            bytes32 d = keccak256(abi.encode("FHISH_USERDEC_V1", block.chainid, address(oracle), id, h));
            sigs[n] = FhishDecryptionOracle.EnvelopeSignature(n, h, nodePk[n], Pqc.sign(n + 1, d));
        }
        sigs[1].node = 0;
        vm.expectRevert("bad signer");
        oracle.confirmDelivery(id, sigs);
        sigs[1].node = 1;
        oracle.confirmDelivery(id, sigs);
        assertEq(oracle.deliverySigners(id), 3);
        vm.expectRevert("unknown or confirmed");
        oracle.confirmDelivery(id, sigs);
    }

    function testNativeReservePrecisionAndPayoutGate() public {
        FhishToken native = new FhishToken(executor, oracle, FhishToken.Mode.Native, address(0), 1e12, 6, "Native", "N");
        vm.deal(address(this), 1 ether);
        vm.expectRevert("unrepresentable deposit");
        native.wrap{value: 1}(address(this), 1);
        native.wrap{value: 1e12}(address(this), 1e12);
        assertEq(native.reserved(), 1);
        TokenApp.Input memory i = input(address(native), address(this), "withdrawal");
        uint256 id = native.unwrap(i.handle, i.proof);
        vm.expectRevert();
        native.onWithdrawal(id, 1);
        vm.expectRevert("empty payout");
        native.collect(payable(bob));
        (bytes32 handle,,,,) = oracle.requests(id);
        assertTrue(executor.publicDecryptable(handle));
        assertFalse(executor.publicDecryptable(FHE.toBytes32(native.confidentialBalanceOf(address(this)))));
    }
}
