// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishBase} from "./utils/FhishBase.sol";
import {Pqc, Merkle} from "./utils/PqcHarness.sol";
import {FhishSettlement} from "../src/FhishSettlement.sol";
import {FhishCommittee} from "../src/FhishCommittee.sol";

contract SettlementTest is FhishBase {
    function _someOps(uint256 n) internal {
        for (uint256 i = 0; i < n; i++) {
            bytes32 a = executor.trivialEncrypt(uint64(i), 5);
            executor.add(a, a);
        }
    }

    function test_batchSignedWithMlDsa87SettlesAfterTheWindow() public {
        _someOps(3);
        (uint256 id, uint256 from, uint256 to) = _postBatch();
        (uint64 fromSeq, uint64 toSeq,,,, uint64 finalAt, FhishSettlement.Status st) = settlement.batches(id);
        assertEq(fromSeq, 1);
        assertEq(toSeq, 6);
        assertEq(uint8(st), uint8(FhishSettlement.Status.Pending));
        uint256 k = 3;
        bytes32[] memory proof = _proof(k, from, to);
        assertFalse(settlement.verifyResult(id, ops[k].seq, ops[k].result, ops[k].digest, proof)); // not final yet
        vm.roll(finalAt);
        assertTrue(settlement.verifyResult(id, ops[k].seq, ops[k].result, ops[k].digest, proof));
        assertFalse(settlement.verifyResult(id, ops[k].seq, ops[k].result, keccak256("other ct"), proof));
        assertFalse(settlement.verifyResult(id, ops[k].seq + 1, ops[k].result, ops[k].digest, proof));
        assertEq(settlement.nextSeq(), 7);
    }

    function test_batchesAreContiguousAndCoverOnlyRecordedOps() public {
        _someOps(1);
        _postBatch();
        _someOps(2);
        (uint256 id,,) = _postBatch();
        (uint64 fromSeq, uint64 toSeq,,,,,) = settlement.batches(id);
        assertEq(fromSeq, 3);
        assertEq(toSeq, 6);
        bytes memory sig = Pqc.sign(COPROCESSOR_SEED, bytes32(0));
        vm.prank(coprocessor);
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.EmptyOrUnknownRange.selector, 7, 9));
        settlement.postBatch(9, new bytes32[](3), new bytes32[](3), coprocessorPk, sig);
    }

    function test_postBatchRejectsStrangersWrongKeysBadSignaturesAndBadLeaves() public {
        _someOps(1);
        _collect();
        uint64 toSeq = executor.seq();
        bytes32 root = Merkle.root(_leaves(0, ops.length));
        bytes32 d = settlement.batchDigest(0, 1, toSeq, executor.accAt(toSeq), root);
        bytes memory sig = Pqc.sign(COPROCESSOR_SEED, d);
        (bytes32[] memory results, bytes32[] memory digests) = _arrays(0, ops.length);
        vm.expectRevert(FhishSettlement.OnlyCoprocessor.selector);
        settlement.postBatch(toSeq, results, digests, coprocessorPk, sig);
        vm.startPrank(coprocessor);
        vm.expectRevert(FhishSettlement.BadCoprocessorKey.selector);
        settlement.postBatch(toSeq, results, digests, Pqc.pk(5), Pqc.sign(5, d));
        bytes32[] memory otherDigests = new bytes32[](digests.length);
        otherDigests[0] = keccak256("another digest");
        vm.expectRevert(FhishSettlement.BadBatchSignature.selector); // the signed root no longer matches the leaves
        settlement.postBatch(toSeq, results, otherDigests, coprocessorPk, sig);
        bytes32[] memory swapped = new bytes32[](results.length);
        (swapped[0], swapped[1]) = (results[1], results[0]);
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.NotProducedAt.selector, results[1], uint64(1)));
        settlement.postBatch(toSeq, swapped, digests, coprocessorPk, sig);
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.LeafCountMismatch.selector, 2, 1, 2));
        settlement.postBatch(toSeq, new bytes32[](1), digests, coprocessorPk, sig);
        settlement.postBatch(toSeq, results, digests, coprocessorPk, sig);
        vm.stopPrank();
    }

    function _postWithWrongDigest(uint256 bad) internal returns (uint256 id, uint256 from, uint256 to, bytes32 honest) {
        _someOps(3);
        _collect();
        honest = ops[bad].digest;
        ops[bad].digest = keccak256("a forged ciphertext");
        (id, from, to) = _postBatch();
    }

    function test_fraudProofInvalidatesTheBatchRewindsAndPaysTheChallenger() public {
        (uint256 id, uint256 from, uint256 to, bytes32 honest) = _postWithWrongDigest(4);
        _someOps(1);
        (uint256 later,,) = _postBatch(); // a later batch builds on the bad one
        bytes32[] memory proof = _proof(4, from, to);
        vm.prank(watcher);
        uint256 cid = settlement.challenge{value: CHALLENGE_BOND}(id, ops[4].seq, ops[4].result, ops[4].digest, proof);
        (,,,,,, FhishSettlement.Status st) = settlement.batches(id);
        assertEq(uint8(st), uint8(FhishSettlement.Status.Challenged));

        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) = _quorum(settlement.verdictDigest(cid, true, honest), 0, 2);
        uint256 before = watcher.balance;
        settlement.resolve(cid, true, honest, idx, pks, sigs);
        assertEq(watcher.balance - before, CHALLENGE_BOND + 2 ether);
        assertEq(settlement.coprocessorBond(), 0);
        (,,,,,, st) = settlement.batches(id);
        assertEq(uint8(st), uint8(FhishSettlement.Status.Invalid));
        (,,,,,, st) = settlement.batches(later);
        assertEq(uint8(st), uint8(FhishSettlement.Status.Invalid));
        assertEq(settlement.nextSeq(), 1);
        vm.roll(block.number + WINDOW + 1);
        assertFalse(settlement.verifyResult(id, ops[1].seq, ops[1].result, ops[1].digest, _proof(1, from, to)));
    }

    function test_rejectedChallengePaysTheCoprocessorAndTheBatchStillFinalises() public {
        _someOps(2);
        (uint256 id, uint256 from, uint256 to) = _postBatch();
        vm.prank(watcher);
        uint256 cid = settlement.challenge{value: CHALLENGE_BOND}(id, ops[2].seq, ops[2].result, ops[2].digest, _proof(2, from, to));
        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) =
            _quorum(settlement.verdictDigest(cid, false, ops[2].digest), 1, 2);
        uint256 before = coprocessor.balance;
        settlement.resolve(cid, false, ops[2].digest, idx, pks, sigs);
        assertEq(coprocessor.balance - before, CHALLENGE_BOND);
        vm.roll(block.number + WINDOW);
        assertTrue(settlement.verifyResult(id, ops[2].seq, ops[2].result, ops[2].digest, _proof(2, from, to)));
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.AlreadyResolved.selector, cid));
        settlement.resolve(cid, false, ops[2].digest, idx, pks, sigs);
    }

    function test_verdictsNeedTwoDistinctCommitteeNodesSigningThatExactRuling() public {
        _someOps(1);
        (uint256 id, uint256 from, uint256 to) = _postBatch();
        vm.prank(watcher);
        uint256 cid = settlement.challenge{value: CHALLENGE_BOND}(id, ops[0].seq, ops[0].result, ops[0].digest, _proof(0, from, to));
        bytes32 d = settlement.verdictDigest(cid, true, bytes32(uint256(1)));
        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) = _quorum(d, 0, 1);

        uint8[] memory one = new uint8[](1);
        bytes[] memory onePk = new bytes[](1);
        bytes[] memory oneSig = new bytes[](1);
        one[0] = 0;
        onePk[0] = pks[0];
        oneSig[0] = sigs[0];
        vm.expectRevert(abi.encodeWithSelector(FhishCommittee.NotEnoughSigners.selector, 1, 2));
        settlement.resolve(cid, true, bytes32(uint256(1)), one, onePk, oneSig);

        uint8[] memory dup = new uint8[](2);
        bytes[] memory dupPk = new bytes[](2);
        bytes[] memory dupSig = new bytes[](2);
        (dup[0], dup[1], dupPk[0], dupPk[1], dupSig[0], dupSig[1]) = (0, 0, pks[0], pks[0], sigs[0], sigs[0]);
        vm.expectRevert(abi.encodeWithSelector(FhishCommittee.DuplicateNode.selector, 0));
        settlement.resolve(cid, true, bytes32(uint256(1)), dup, dupPk, dupSig);

        bytes[] memory swapped = new bytes[](2);
        (swapped[0], swapped[1]) = (pks[1], pks[0]);
        vm.expectRevert(abi.encodeWithSelector(FhishCommittee.WrongNodeKey.selector, 0));
        settlement.resolve(cid, true, bytes32(uint256(1)), idx, swapped, sigs);

        // signatures for "fraud" cannot be used to claim "no fraud"
        vm.expectRevert(abi.encodeWithSelector(FhishCommittee.BadNodeSignature.selector, 0));
        settlement.resolve(cid, false, bytes32(uint256(1)), idx, pks, sigs);
    }

    function test_challengesNeedTheExactBondAValidProofAndAnOpenWindow() public {
        _someOps(1);
        (uint256 id, uint256 from, uint256 to) = _postBatch();
        bytes32[] memory proof = _proof(1, from, to);
        vm.startPrank(watcher);
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.WrongBond.selector, 1 wei, CHALLENGE_BOND));
        settlement.challenge{value: 1 wei}(id, ops[1].seq, ops[1].result, ops[1].digest, proof);
        vm.expectRevert(FhishSettlement.BadProof.selector);
        settlement.challenge{value: CHALLENGE_BOND}(id, ops[1].seq, ops[1].result, keccak256("not posted"), proof);
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.NotProducedAt.selector, ops[1].result, ops[0].seq));
        settlement.challenge{value: CHALLENGE_BOND}(id, ops[0].seq, ops[1].result, ops[1].digest, proof);
        vm.roll(block.number + WINDOW);
        vm.expectRevert(abi.encodeWithSelector(FhishSettlement.NotChallengeable.selector, id));
        settlement.challenge{value: CHALLENGE_BOND}(id, ops[1].seq, ops[1].result, ops[1].digest, proof);
        vm.stopPrank();
    }

    function test_noBondNoBatch() public {
        FhishSettlement fresh = new FhishSettlement(executor, committee, coprocessor, WINDOW, CHALLENGE_BOND);
        executor.trivialEncrypt(1, 5);
        vm.prank(coprocessor);
        vm.expectRevert(FhishSettlement.NoBond.selector);
        fresh.postBatch(1, new bytes32[](1), new bytes32[](1), coprocessorPk, new bytes(4627));
    }
}
