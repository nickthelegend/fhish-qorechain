// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PQC} from "./lib/PQC.sol";
import {FhishExecutor} from "./FhishExecutor.sol";
import {FhishCommittee} from "./FhishCommittee.sol";

/// Settlement of the coprocessor's results: ML-DSA-87 signed batches, a challenge window, and fraud proofs.
///
/// A batch covers the operations `fromSeq..toSeq` recorded by the executor. It commits to the executor's operation
/// hash chain at `toSeq` (so the batch is about exactly those operations) and to a Merkle root of
/// `(seq, result handle, sha3-256 digest of the result ciphertext)` leaves, which the contract computes from the
/// leaves posted in calldata (so they are always available on chain). The coprocessor signs it with its ML-DSA-87
/// key and the chain checks the signature with the pqcVerify precompile.
///
/// TFHE evaluation is deterministic with the public server key, so a watchtower re-runs every operation and compares
/// digests. If one differs it challenges with a bond, freezing the batch. The committee (k of n) re-runs the disputed
/// operation, compares the two ciphertexts homomorphically (FHE eq, threshold-decrypted to a single bit, so the
/// value itself is never revealed) and signs a verdict. Fraud invalidates the batch and every later one, rewinds the
/// settled sequence and pays the coprocessor's bond to the challenger.
contract FhishSettlement {
    enum Status {
        None,
        Pending,
        Challenged,
        Invalid
    }

    struct Batch {
        uint64 fromSeq;
        uint64 toSeq;
        bytes32 opsAcc;
        bytes32 resultsRoot;
        uint64 postedAt;
        uint64 finalAt;
        Status status;
    }

    struct Challenge {
        uint64 batchId;
        uint64 seq;
        bytes32 result;
        bytes32 postedDigest;
        address challenger;
        uint256 bond;
        bool resolved;
        bool fraud;
    }

    FhishExecutor public immutable executor;
    FhishCommittee public immutable committee;
    address public immutable coprocessor;
    uint64 public immutable challengeWindow;
    uint256 public immutable challengeBond;

    uint256 public coprocessorBond;
    uint64 public nextSeq = 1;
    Batch[] public batches;
    Challenge[] public challenges;

    event BondPosted(uint256 amount, uint256 total);
    event BatchPosted(
        uint256 indexed batchId, uint64 fromSeq, uint64 toSeq, bytes32 opsAcc, bytes32 resultsRoot, uint64 finalAt
    );
    event BatchLeaves(uint256 indexed batchId, bytes32[] results, bytes32[] digests);
    event BatchChallenged(uint256 indexed batchId, uint256 indexed challengeId, uint64 seq, address challenger);
    event FraudProven(uint256 indexed batchId, uint256 indexed challengeId, bytes32 correctDigest, uint256 payout);
    event ChallengeRejected(uint256 indexed batchId, uint256 indexed challengeId);
    event BatchesInvalidated(uint256 fromBatchId, uint256 toBatchId, uint64 rewoundTo);

    error OnlyCoprocessor();
    error EmptyOrUnknownRange(uint64 fromSeq, uint64 toSeq);
    error LeafCountMismatch(uint256 want, uint256 results, uint256 digests);
    error BadCoprocessorKey();
    error BadBatchSignature();
    error NoBond();
    error WrongBond(uint256 sent, uint256 want);
    error NotChallengeable(uint256 batchId);
    error SeqNotInBatch(uint64 seq);
    error NotProducedAt(bytes32 result, uint64 seq);
    error BadProof();
    error AlreadyResolved(uint256 challengeId);
    error TransferFailed();

    constructor(
        FhishExecutor executor_,
        FhishCommittee committee_,
        address coprocessor_,
        uint64 challengeWindow_,
        uint256 challengeBond_
    ) {
        executor = executor_;
        committee = committee_;
        coprocessor = coprocessor_;
        challengeWindow = challengeWindow_;
        challengeBond = challengeBond_;
    }

    modifier onlyCoprocessor() {
        if (msg.sender != coprocessor) revert OnlyCoprocessor();
        _;
    }

    function batchCount() external view returns (uint256) {
        return batches.length;
    }

    function challengeCount() external view returns (uint256) {
        return challenges.length;
    }

    function postBond() external payable onlyCoprocessor {
        coprocessorBond += msg.value;
        emit BondPosted(msg.value, coprocessorBond);
    }

    function batchDigest(uint256 batchId, uint64 fromSeq, uint64 toSeq, bytes32 opsAcc, bytes32 resultsRoot)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode("FHISH_BATCH_V1", block.chainid, address(this), batchId, fromSeq, toSeq, opsAcc, resultsRoot));
    }

    /// Post results for every operation from `nextSeq` to `toSeq`, signed with the coprocessor's ML-DSA-87 key.
    /// The leaves go on chain as calldata and in `BatchLeaves`, so a watchtower never depends on the coprocessor to
    /// learn what was claimed; the contract checks each result was produced at its seq and computes the root itself.
    function postBatch(
        uint64 toSeq,
        bytes32[] calldata results,
        bytes32[] calldata digests,
        bytes calldata pubkey,
        bytes calldata signature
    ) external onlyCoprocessor returns (uint256 batchId) {
        if (coprocessorBond == 0) revert NoBond();
        uint64 fromSeq = nextSeq;
        if (toSeq < fromSeq || toSeq > executor.seq()) revert EmptyOrUnknownRange(fromSeq, toSeq);
        uint256 n = toSeq - fromSeq + 1;
        if (results.length != n || digests.length != n) revert LeafCountMismatch(n, results.length, digests.length);
        if (keccak256(pubkey) != executor.coprocessorKeyHash()) revert BadCoprocessorKey();
        bytes32[] memory level = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            uint64 s_ = fromSeq + uint64(i);
            if (executor.producedBy(results[i]) != s_) revert NotProducedAt(results[i], s_);
            level[i] = leaf(s_, results[i], digests[i]);
        }
        bytes32 resultsRoot = _root(level);
        bytes32 opsAcc = executor.accAt(toSeq);
        batchId = batches.length;
        if (!PQC.verifyDigest(pubkey, signature, batchDigest(batchId, fromSeq, toSeq, opsAcc, resultsRoot))) {
            revert BadBatchSignature();
        }
        uint64 finalAt = uint64(block.number) + challengeWindow;
        batches.push(Batch(fromSeq, toSeq, opsAcc, resultsRoot, uint64(block.number), finalAt, Status.Pending));
        nextSeq = toSeq + 1;
        emit BatchPosted(batchId, fromSeq, toSeq, opsAcc, resultsRoot, finalAt);
        emit BatchLeaves(batchId, results, digests);
    }

    /// Sorted-pair Merkle root, odd node promoted (in place).
    function _root(bytes32[] memory level) internal pure returns (bytes32) {
        uint256 n = level.length;
        while (n > 1) {
            uint256 m = 0;
            for (uint256 i = 0; i < n; i += 2) {
                level[m++] = i + 1 < n ? _pair(level[i], level[i + 1]) : level[i];
            }
            n = m;
        }
        return level[0];
    }

    function _pair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }

    // ------------------------------------------------------------------ results

    function leaf(uint64 seq, bytes32 result, bytes32 digest) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(seq, result, digest))));
    }

    /// Sorted-pair Merkle proof (the OpenZeppelin convention).
    function _verify(bytes32[] calldata proof, bytes32 root, bytes32 node) internal pure returns (bool) {
        for (uint256 i = 0; i < proof.length; i++) {
            bytes32 p = proof[i];
            node = _pair(node, p);
        }
        return node == root;
    }

    function isFinal(uint256 batchId) public view returns (bool) {
        Batch storage b = batches[batchId];
        return b.status == Status.Pending && block.number >= b.finalAt;
    }

    /// True if `result` (produced at `seq`) has ciphertext digest `digest` in a final batch.
    function verifyResult(uint256 batchId, uint64 seq, bytes32 result, bytes32 digest, bytes32[] calldata proof)
        external
        view
        returns (bool)
    {
        if (batchId >= batches.length || !isFinal(batchId)) return false;
        Batch storage b = batches[batchId];
        if (seq < b.fromSeq || seq > b.toSeq || executor.producedBy(result) != seq) return false;
        return _verify(proof, b.resultsRoot, leaf(seq, result, digest));
    }

    // ------------------------------------------------------------------ challenges

    /// Dispute the digest the coprocessor posted for one operation. Freezes the batch until the committee rules.
    function challenge(uint256 batchId, uint64 seq, bytes32 result, bytes32 postedDigest, bytes32[] calldata proof)
        external
        payable
        returns (uint256 challengeId)
    {
        if (msg.value != challengeBond) revert WrongBond(msg.value, challengeBond);
        Batch storage b = batches[batchId];
        if (b.status != Status.Pending || block.number >= b.finalAt) revert NotChallengeable(batchId);
        if (seq < b.fromSeq || seq > b.toSeq) revert SeqNotInBatch(seq);
        if (executor.producedBy(result) != seq) revert NotProducedAt(result, seq);
        if (!_verify(proof, b.resultsRoot, leaf(seq, result, postedDigest))) revert BadProof();
        b.status = Status.Challenged;
        challengeId = challenges.length;
        challenges.push(Challenge(uint64(batchId), seq, result, postedDigest, msg.sender, msg.value, false, false));
        emit BatchChallenged(batchId, challengeId, seq, msg.sender);
    }

    function verdictDigest(uint256 challengeId, bool fraud, bytes32 correctDigest) public view returns (bytes32) {
        Challenge storage c = challenges[challengeId];
        return keccak256(
            abi.encode(
                "FHISH_VERDICT_V1", block.chainid, address(this), challengeId, c.batchId, c.seq, c.postedDigest, fraud, correctDigest
            )
        );
    }

    /// The committee's ruling, signed by `threshold` nodes with ML-DSA-87.
    function resolve(
        uint256 challengeId,
        bool fraud,
        bytes32 correctDigest,
        uint8[] calldata idx,
        bytes[] calldata pks,
        bytes[] calldata sigs
    ) external {
        Challenge storage c = challenges[challengeId];
        if (c.resolved) revert AlreadyResolved(challengeId);
        committee.verifyQuorum(verdictDigest(challengeId, fraud, correctDigest), idx, pks, sigs);
        c.resolved = true;
        c.fraud = fraud;
        Batch storage b = batches[c.batchId];
        if (fraud) {
            uint64 rewind = b.fromSeq;
            for (uint256 i = c.batchId; i < batches.length; i++) {
                batches[i].status = Status.Invalid;
            }
            nextSeq = rewind;
            emit BatchesInvalidated(c.batchId, batches.length - 1, rewind);
            uint256 payout = c.bond + coprocessorBond;
            coprocessorBond = 0;
            emit FraudProven(c.batchId, challengeId, correctDigest, payout);
            _pay(c.challenger, payout);
        } else {
            b.status = Status.Pending;
            emit ChallengeRejected(c.batchId, challengeId);
            _pay(coprocessor, c.bond);
        }
    }

    function _pay(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
