// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishBase} from "./utils/FhishBase.sol";
import {SpendMandate} from "../src/examples/SpendMandate.sol";
import {EncryptedScore} from "../src/examples/EncryptedScore.sol";
import {FhishExecutor} from "../src/FhishExecutor.sol";
import {externalEuint64} from "../src/FHE.sol";

contract MandateTest is FhishBase {
    SpendMandate mandate;
    address agent = makeAddr("agent");
    address shop = makeAddr("shop");

    function setUp() public override {
        super.setUp();
        mandate = new SpendMandate(executor, oracle, token, alice, agent);
        vm.deal(agent, 1 ether);
    }

    function test_theAgentSpendsWithoutEverBeingAllowedToReadItsLimit() public {
        vm.prank(alice);
        mandate.fund{value: 3 ether}();
        (bytes32 h, bytes memory proof) = _input(address(mandate), alice, keccak256("alice: limit 1000000"), 5);
        vm.prank(alice);
        mandate.setLimit(externalEuint64.wrap(h), proof);
        bytes32 limit = mandate.remaining();
        assertTrue(executor.isAllowed(limit, alice));
        assertFalse(executor.isAllowed(limit, agent));

        (bytes32 p, bytes memory pproof) = _input(address(mandate), agent, keccak256("agent: pay 400000"), 5);
        vm.prank(agent);
        mandate.pay(shop, externalEuint64.wrap(p), pproof);
        bytes32 left = mandate.remaining();
        assertTrue(left != limit);
        assertTrue(executor.isAllowed(left, alice));
        assertFalse(executor.isAllowed(left, agent)); // still unreadable to the agent
        assertTrue(executor.isAllowed(token.balanceOf(shop), shop));
        assertFalse(executor.isAllowed(token.balanceOf(shop), agent));
    }

    function test_onlyTheOwnerSetsLimitsAndOnlyTheAgentPays() public {
        (bytes32 h, bytes memory proof) = _input(address(mandate), bob, keccak256("ct"), 5);
        vm.prank(bob);
        vm.expectRevert(SpendMandate.OnlyOwner.selector);
        mandate.setLimit(externalEuint64.wrap(h), proof);
        vm.prank(alice);
        vm.expectRevert(SpendMandate.OnlyAgent.selector);
        mandate.pay(shop, externalEuint64.wrap(h), proof);
        vm.prank(agent);
        vm.expectRevert(SpendMandate.NoLimit.selector);
        mandate.pay(shop, externalEuint64.wrap(h), proof);
    }

    function test_theAgentCannotReuseTheOwnersAttestedInput() public {
        (bytes32 h, bytes memory proof) = _input(address(mandate), alice, keccak256("alice ct"), 5);
        vm.prank(alice);
        mandate.setLimit(externalEuint64.wrap(h), proof);
        vm.prank(agent); // bound to alice, not the agent
        vm.expectRevert(FhishExecutor.BadInputHandle.selector);
        mandate.pay(shop, externalEuint64.wrap(h), proof);
    }
}

contract ScoreTest is FhishBase {
    EncryptedScore score;
    address lender = makeAddr("lender");

    function setUp() public override {
        super.setUp();
        uint64[] memory w = new uint64[](3);
        (w[0], w[1], w[2]) = (3, 2, 5);
        score = new EncryptedScore(executor, oracle, lender, w, 100, 700);
    }

    function _apply(address who) internal returns (uint256 id) {
        externalEuint64[] memory xs = new externalEuint64[](3);
        bytes[] memory proofs = new bytes[](3);
        for (uint256 i = 0; i < 3; i++) {
            (bytes32 h, bytes memory p) = _input(address(score), who, keccak256(abi.encode(who, i)), 5);
            xs[i] = externalEuint64.wrap(h);
            proofs[i] = p;
        }
        vm.prank(who);
        id = score.submit(xs, proofs);
    }

    function test_theLenderLearnsOnlyTheDecisionAndOnlyAfterSettlement() public {
        uint256 id = _apply(alice);
        (, bytes32 s, bytes32 approved,,) = score.applications(id);
        assertTrue(executor.isAllowed(s, alice));
        assertFalse(executor.isAllowed(s, lender));
        assertFalse(executor.publicDecryptable(s));
        assertTrue(executor.publicDecryptable(approved));
        assertEq(executor.typeOf(approved), 0);

        (uint256 batchId, uint256 from, uint256 to) = _postBatch();
        vm.roll(block.number + WINDOW);
        uint256 k = _indexOf(approved);
        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) =
            _quorum(oracle.decryptionDigest(id, approved, ops[k].digest, 1), 0, 1);
        oracle.fulfill(id, 1, ops[k].digest, uint64(batchId), _proof(k, from, to), idx, pks, sigs);
        (,,, bool decided, bool ok) = score.applications(id);
        assertTrue(decided);
        assertTrue(ok);
    }

    function test_theModelRunsAsMulAndAddOnEncryptedFeatures() public {
        _apply(bob);
        _collect();
        // 3 inputs, a bias constant, 3 mulScalar, 3 add, a threshold constant, 1 le
        uint256 u64Results;
        for (uint256 i = 0; i < ops.length; i++) {
            if (executor.typeOf(ops[i].result) == 5) u64Results++;
        }
        assertEq(ops.length, 12);
        assertEq(u64Results, 11); // everything but the final ebool
    }

    function test_wrongFeatureCountIsRefused() public {
        externalEuint64[] memory xs = new externalEuint64[](2);
        bytes[] memory proofs = new bytes[](2);
        vm.expectRevert(abi.encodeWithSelector(EncryptedScore.WrongFeatureCount.selector, 2, 3));
        score.submit(xs, proofs);
    }
}
