// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {Pqc, Merkle} from "./PqcHarness.sol";
import {FhishExecutor} from "../../src/FhishExecutor.sol";
import {FhishCommittee} from "../../src/FhishCommittee.sol";
import {FhishSettlement} from "../../src/FhishSettlement.sol";
import {FhishDecryptionOracle} from "../../src/FhishDecryptionOracle.sol";
import {SealKeyRegistry} from "../../src/SealKeyRegistry.sol";
import {ConfidentialQOR} from "../../src/examples/ConfidentialQOR.sol";

/// Deploys the whole Fhish stack with real ML-DSA-87 keys (test seeds) and tracks every recorded op.
/// Ciphertext digests here are stand-ins (the contracts only commit to them); the e2e run uses real TFHE digests.
abstract contract FhishBase is Test {
    uint256 constant COPROCESSOR_SEED = 100;
    uint256 constant NODE0 = 1;
    uint256 constant NODE1 = 2;
    uint256 constant NODE2 = 3;
    uint64 constant WINDOW = 10;
    uint256 constant CHALLENGE_BOND = 0.5 ether;

    FhishExecutor executor;
    FhishCommittee committee;
    FhishSettlement settlement;
    SealKeyRegistry sealKeys;
    FhishDecryptionOracle oracle;
    ConfidentialQOR token;

    address coprocessor = makeAddr("coprocessor");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address watcher = makeAddr("watcher");

    bytes coprocessorPk;
    bytes[3] nodePk;

    struct OpRec {
        uint64 seq;
        bytes32 result;
        bytes32 digest;
    }

    OpRec[] ops;
    uint256 posted; // ops already in a batch

    function setUp() public virtual {
        Pqc.install();
        coprocessorPk = Pqc.pk(COPROCESSOR_SEED);
        nodePk[0] = Pqc.pk(NODE0);
        nodePk[1] = Pqc.pk(NODE1);
        nodePk[2] = Pqc.pk(NODE2);
        bytes32[] memory hashes = new bytes32[](3);
        for (uint256 i = 0; i < 3; i++) {
            hashes[i] = keccak256(nodePk[i]);
        }
        executor = new FhishExecutor(keccak256(coprocessorPk));
        committee = new FhishCommittee(hashes, 2);
        settlement = new FhishSettlement(executor, committee, coprocessor, WINDOW, CHALLENGE_BOND);
        sealKeys = new SealKeyRegistry(false);
        oracle = new FhishDecryptionOracle(executor, settlement, committee, sealKeys);
        token = new ConfidentialQOR(executor, oracle);
        vm.deal(coprocessor, 10 ether);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(watcher, 10 ether);
        vm.prank(coprocessor);
        settlement.postBond{value: 2 ether}();
        vm.recordLogs();
    }

    /// Pull FheOp events recorded since the last call into `ops`, with a stand-in digest per result.
    function _collect() internal {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 sig = FhishExecutor.FheOp.selector;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != address(executor) || logs[i].topics[0] != sig) continue;
            uint64 s = uint64(uint256(logs[i].topics[1]));
            bytes32 r = logs[i].topics[2];
            ops.push(OpRec(s, r, keccak256(abi.encode("ct", r))));
        }
    }

    function _leaves(uint256 from, uint256 to) internal view returns (bytes32[] memory leaves) {
        leaves = new bytes32[](to - from);
        for (uint256 i = from; i < to; i++) {
            leaves[i - from] = settlement.leaf(ops[i].seq, ops[i].result, ops[i].digest);
        }
    }

    /// Post every collected op as one batch, signed with the coprocessor's ML-DSA-87 key.
    function _postBatch() internal returns (uint256 batchId, uint256 from, uint256 to) {
        _collect();
        from = posted;
        to = ops.length;
        bytes32 root = Merkle.root(_leaves(from, to));
        uint64 toSeq = ops[to - 1].seq;
        batchId = settlement.batchCount();
        bytes32 d = settlement.batchDigest(batchId, ops[from].seq, toSeq, executor.accAt(toSeq), root);
        (bytes32[] memory results, bytes32[] memory digests) = _arrays(from, to);
        bytes memory sig = Pqc.sign(COPROCESSOR_SEED, d);
        vm.prank(coprocessor);
        settlement.postBatch(toSeq, results, digests, coprocessorPk, sig);
        posted = to;
    }

    function _arrays(uint256 from, uint256 to) internal view returns (bytes32[] memory results, bytes32[] memory digests) {
        results = new bytes32[](to - from);
        digests = new bytes32[](to - from);
        for (uint256 i = from; i < to; i++) {
            results[i - from] = ops[i].result;
            digests[i - from] = ops[i].digest;
        }
    }

    function _proof(uint256 opIndex, uint256 from, uint256 to) internal view returns (bytes32[] memory) {
        return Merkle.proof(_leaves(from, to), opIndex - from);
    }

    function _indexOf(bytes32 result) internal view returns (uint256) {
        for (uint256 i = 0; i < ops.length; i++) {
            if (ops[i].result == result) return i;
        }
        revert("result not recorded");
    }

    function _quorum(bytes32 digest, uint8 a, uint8 b)
        internal
        returns (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs)
    {
        idx = new uint8[](2);
        pks = new bytes[](2);
        sigs = new bytes[](2);
        uint8[2] memory who = [a, b];
        for (uint256 i = 0; i < 2; i++) {
            idx[i] = who[i];
            pks[i] = nodePk[who[i]];
            sigs[i] = Pqc.sign(uint256(who[i]) + 1, digest);
        }
    }

    function _input(address app, address user, bytes32 ctDigest, uint8 t)
        internal
        returns (bytes32 handle, bytes memory proof)
    {
        handle = executor.inputHandleOf(ctDigest, user, app, t);
        bytes memory sig = Pqc.sign(COPROCESSOR_SEED, executor.inputAttestationDigest(handle, ctDigest, user, app));
        proof = abi.encode(ctDigest, coprocessorPk, sig);
    }
}
