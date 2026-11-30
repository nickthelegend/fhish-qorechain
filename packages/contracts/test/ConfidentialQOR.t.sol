// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishBase} from "./utils/FhishBase.sol";
import {Pqc} from "./utils/PqcHarness.sol";
import {FhishDecryptionOracle} from "../src/FhishDecryptionOracle.sol";
import {FhishCommittee} from "../src/FhishCommittee.sol";
import {FhishApp} from "../src/FhishApp.sol";
import {ConfidentialQOR} from "../src/examples/ConfidentialQOR.sol";
import {externalEuint64} from "../src/FHE.sol";

contract ConfidentialQORTest is FhishBase {
    struct Fulfil {
        uint256 id;
        bytes32 handle;
        bytes32 digest;
        uint64 batchId;
        bytes32[] proof;
    }

    function _unwrapRequest(address who, uint64 units) internal returns (Fulfil memory f) {
        vm.prank(who);
        f.id = token.unwrap(units);
        (,, f.handle) = token.pendingUnwraps(f.id);
        (uint256 batchId, uint256 from, uint256 to) = _postBatch();
        uint256 k = _indexOf(f.handle);
        f.digest = ops[k].digest;
        f.batchId = uint64(batchId);
        f.proof = _proof(k, from, to);
    }

    function _settle(Fulfil memory f, uint64 plaintext, uint8 a, uint8 b) internal {
        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) =
            _quorum(oracle.decryptionDigest(f.id, f.handle, f.digest, plaintext), a, b);
        oracle.fulfill(f.id, plaintext, f.digest, f.batchId, f.proof, idx, pks, sigs);
    }

    function test_wrapTransferUnwrapPaysOnlyAgainstASettledThresholdReceipt() public {
        vm.prank(alice);
        token.wrap{value: 5 ether}(); // 5,000,000 micro-QOR
        bytes32 aliceBal = token.balanceOf(alice);
        assertTrue(executor.isAllowed(aliceBal, alice));
        assertFalse(executor.isAllowed(aliceBal, bob));

        (bytes32 h, bytes memory proof) = _input(address(token), alice, keccak256("alice: encrypt(1500000)"), 5);
        vm.prank(alice);
        token.confidentialTransfer(bob, externalEuint64.wrap(h), proof);
        assertTrue(executor.isAllowed(token.balanceOf(bob), bob));
        assertFalse(executor.isAllowed(token.balanceOf(bob), alice));

        Fulfil memory f = _unwrapRequest(alice, 2_000_000);
        vm.roll(block.number + WINDOW);
        uint256 before = alice.balance;
        _settle(f, 2_000_000, 0, 2);
        assertEq(alice.balance - before, 2 ether);
        assertEq(token.wrappedWei(), 3 ether);
        (bytes32 rh, uint64 pt, bytes32 cd, uint64 bid,, uint256 signers,, bytes32 receiptHash) = oracle.receipts(f.id);
        assertEq(rh, f.handle);
        assertEq(pt, 2_000_000);
        assertEq(cd, f.digest);
        assertEq(bid, f.batchId);
        assertEq(signers, 0x5); // nodes 0 and 2
        assertTrue(receiptHash != bytes32(0));
    }

    function test_anUnwrapTheBalanceCannotCoverPaysNothing() public {
        vm.prank(bob);
        token.wrap{value: 1 ether}();
        Fulfil memory f = _unwrapRequest(bob, 9_000_000);
        vm.roll(block.number + WINDOW);
        uint256 before = bob.balance;
        _settle(f, 0, 1, 2); // the committee decrypts `moved`, which is 0
        assertEq(bob.balance, before);
        assertEq(token.wrappedWei(), 1 ether);
    }

    function test_fulfilRefusesUnsettledForgedOrReplayedResults() public {
        vm.prank(alice);
        token.wrap{value: 1 ether}();
        Fulfil memory f = _unwrapRequest(alice, 1_000_000);
        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) =
            _quorum(oracle.decryptionDigest(f.id, f.handle, f.digest, 1_000_000), 0, 1);

        // still inside the challenge window
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.NotSettled.selector, f.handle));
        oracle.fulfill(f.id, 1_000_000, f.digest, f.batchId, f.proof, idx, pks, sigs);
        vm.roll(block.number + WINDOW);

        // a digest that is not the posted one
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.NotSettled.selector, f.handle));
        oracle.fulfill(f.id, 1_000_000, keccak256("other"), f.batchId, f.proof, idx, pks, sigs);

        // signatures over 1,000,000 cannot pay out 900,000,000
        vm.expectRevert(abi.encodeWithSelector(FhishCommittee.BadNodeSignature.selector, 0));
        oracle.fulfill(f.id, 900_000_000, f.digest, f.batchId, f.proof, idx, pks, sigs);

        oracle.fulfill(f.id, 1_000_000, f.digest, f.batchId, f.proof, idx, pks, sigs);
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.AlreadyDone.selector, f.id));
        oracle.fulfill(f.id, 1_000_000, f.digest, f.batchId, f.proof, idx, pks, sigs);
    }

    function test_oneNodeAloneCannotDecideAPayout() public {
        vm.prank(alice);
        token.wrap{value: 1 ether}();
        Fulfil memory f = _unwrapRequest(alice, 1_000_000);
        vm.roll(block.number + WINDOW);
        uint8[] memory idx = new uint8[](1);
        bytes[] memory pks = new bytes[](1);
        bytes[] memory sigs = new bytes[](1);
        idx[0] = 1;
        pks[0] = nodePk[1];
        sigs[0] = Pqc.sign(NODE1, oracle.decryptionDigest(f.id, f.handle, f.digest, 1_000_000));
        vm.expectRevert(abi.encodeWithSelector(FhishCommittee.NotEnoughSigners.selector, 1, 2));
        oracle.fulfill(f.id, 1_000_000, f.digest, f.batchId, f.proof, idx, pks, sigs);
    }

    function test_decryptionRequestsNeedAccessAndAPublicFlag() public {
        vm.prank(alice);
        token.wrap{value: 1 ether}();
        bytes32 bal = token.balanceOf(alice);
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.NotPubliclyDecryptable.selector, bal));
        oracle.requestDecryption(bal, bytes4(0));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.NotAllowed.selector, bal, bob));
        oracle.requestUserDecryption(bal);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.NoSealKey.selector, alice));
        oracle.requestUserDecryption(bal);
    }

    function test_onlyTheOracleCanSettleAnUnwrap() public {
        vm.expectRevert(FhishApp.OnlyOracle.selector);
        token.onUnwrap(0, 1);
    }

    function test_wrapRejectsDustAndZero() public {
        vm.startPrank(alice);
        vm.expectRevert(ConfidentialQOR.BadAmount.selector);
        token.wrap{value: 0}();
        vm.expectRevert(ConfidentialQOR.BadAmount.selector);
        token.wrap{value: 1e12 + 1}();
        vm.stopPrank();
    }
}
