// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishExecutor} from "./FhishExecutor.sol";
import {FhishSettlement} from "./FhishSettlement.sol";
import {FhishCommittee} from "./FhishCommittee.sol";
import {PQC} from "./lib/PQC.sol";
import {SealKeyRegistry} from "./SealKeyRegistry.sol";

/// k-of-n threshold decryption, verified on chain.
///
/// Public decryption (for example an unwrap amount): an app asks for a handle it may read that was made publicly
/// decryptable. Each committee node computes a partial decryption with its two key shares; any two nodes together
/// recover the value. Each node then signs (ML-DSA-87) the request, the handle, the ciphertext digest and the
/// value. `fulfill` accepts the value only if the ciphertext digest is proven in a final, unchallenged settlement
/// batch and `threshold` distinct nodes signed it. It stores a settlement receipt and calls the app back.
///
/// User decryption: `requestUserDecryption` records, on chain, that an account allowed on a handle asked to read it.
/// Nodes answer off chain with their partials sealed (ML-KEM-1024, QoreSeal) to the account's registered key and
/// signed with ML-DSA-87, so only that account can combine them.
contract FhishDecryptionOracle {
    struct Request {
        bytes32 handle;
        address requester;
        bytes4 callback;
        uint64 requestedAt;
        bool done;
    }

    struct Receipt {
        bytes32 handle;
        uint64 plaintext;
        bytes32 ctDigest;
        uint64 batchId;
        uint64 seq;
        uint256 signers;
        uint64 settledAt;
        bytes32 receiptHash;
    }

    FhishExecutor public immutable executor;
    FhishSettlement public immutable settlement;
    FhishCommittee public immutable committee;
    SealKeyRegistry public immutable sealKeys;

    Request[] public requests;
    mapping(uint256 => Receipt) public receipts;
    uint256 public userRequestCount;

    mapping(uint256 => bytes32) public userRequestCommitment;
    mapping(uint256 => uint256) public deliverySigners;

    struct EnvelopeSignature {
        uint8 node;
        bytes32 envelopeHash;
        bytes publicKey;
        bytes signature;
    }

    event PrivateDelivery(uint256 indexed id, bytes32 indexed commitment, uint256 signers);
    event DecryptionRequested(uint256 indexed id, bytes32 indexed handle, address indexed requester, bytes4 callback);
    event DecryptionSettled(
        uint256 indexed id,
        bytes32 indexed handle,
        uint64 plaintext,
        bytes32 ctDigest,
        uint64 batchId,
        uint256 signers,
        bytes32 receiptHash
    );
    event CallbackResult(uint256 indexed id, bool ok);
    event UserDecryptionRequested(
        uint256 indexed id, bytes32 indexed handle, address indexed user, bytes32 kemKeyHash
    );

    error NotPubliclyDecryptable(bytes32 handle);
    error NotAllowed(bytes32 handle, address account);
    error AlreadyDone(uint256 id);
    error NotSettled(bytes32 handle);
    error NoSealKey(address user);

    constructor(FhishExecutor executor_, FhishSettlement settlement_, FhishCommittee committee_, SealKeyRegistry sealKeys_) {
        executor = executor_;
        settlement = settlement_;
        committee = committee_;
        sealKeys = sealKeys_;
    }

    function requestCount() external view returns (uint256) {
        return requests.length;
    }

    function requestDecryption(bytes32 handle, bytes4 callback) external returns (uint256 id) {
        if (!executor.publicDecryptable(handle)) revert NotPubliclyDecryptable(handle);
        if (!executor.isAllowed(handle, msg.sender)) revert NotAllowed(handle, msg.sender);
        id = requests.length;
        requests.push(Request(handle, msg.sender, callback, uint64(block.number), false));
        emit DecryptionRequested(id, handle, msg.sender, callback);
    }

    function decryptionDigest(uint256 id, bytes32 handle, bytes32 ctDigest, uint64 plaintext)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode("FHISH_DECRYPT_V1", block.chainid, address(this), id, handle, ctDigest, plaintext));
    }

    function fulfill(
        uint256 id,
        uint64 plaintext,
        bytes32 ctDigest,
        uint64 batchId,
        bytes32[] calldata proof,
        uint8[] calldata idx,
        bytes[] calldata pks,
        bytes[] calldata sigs
    ) external {
        Request storage r = requests[id];
        if (r.done) revert AlreadyDone(id);
        uint64 seq = executor.producedBy(r.handle);
        if (!settlement.verifyResult(batchId, seq, r.handle, ctDigest, proof)) revert NotSettled(r.handle);
        uint256 signers = committee.verifyQuorum(decryptionDigest(id, r.handle, ctDigest, plaintext), idx, pks, sigs);
        r.done = true;
        bytes32 receiptHash = keccak256(
            abi.encode("FHISH_RECEIPT_V1", block.chainid, address(this), id, r.handle, plaintext, ctDigest, batchId, seq, signers)
        );
        receipts[id] = Receipt(r.handle, plaintext, ctDigest, batchId, seq, signers, uint64(block.number), receiptHash);
        emit DecryptionSettled(id, r.handle, plaintext, ctDigest, batchId, signers, receiptHash);
        (bool ok,) = r.requester.call(abi.encodeWithSelector(r.callback, id, plaintext));
        emit CallbackResult(id, ok);
    }

    /// Ask the committee to re-encrypt a value to the caller. Nodes check this event before they answer.
    function requestUserDecryption(bytes32 handle) external returns (uint256 id) {
        return requestUserDecryptionFor(handle, msg.sender);
    }

    /// A handle owner can authorize a single sealed delivery without issuing a permanent executor ACL.
    function requestUserDecryptionFor(bytes32 handle, address reader) public returns (uint256 id) {
        if (!executor.isAllowed(handle, msg.sender)) revert NotAllowed(handle, msg.sender);
        bytes32 kem = sealKeys.kemKeyHash(reader);
        if (kem == bytes32(0)) revert NoSealKey(reader);
        id = ++userRequestCount;
        userRequestCommitment[id] = keccak256(abi.encode(handle, reader, kem));
        emit UserDecryptionRequested(id, handle, reader, kem);
    }

    /// Proves that distinct KMS nodes produced sealed envelopes for this exact request.
    function confirmDelivery(uint256 id, EnvelopeSignature[] calldata envelopes) external {
        require(userRequestCommitment[id] != 0 && deliverySigners[id] == 0, "unknown or confirmed");
        require(envelopes.length >= committee.threshold(), "below quorum");
        uint256 bitmap;
        for (uint256 i; i < envelopes.length; ++i) {
            EnvelopeSignature calldata e = envelopes[i];
            uint256 bit = uint256(1) << e.node;
            require(bitmap & bit == 0 && committee.nodeKeyHash(e.node) == keccak256(e.publicKey), "bad signer");
            bytes32 digest = keccak256(abi.encode("FHISH_USERDEC_V1", block.chainid, address(this), id, e.envelopeHash));
            require(PQC.verifyDigest(e.publicKey, e.signature, digest), "bad envelope signature");
            bitmap |= bit;
        }
        deliverySigners[id] = bitmap;
        emit PrivateDelivery(id, userRequestCommitment[id], bitmap);
    }
}
