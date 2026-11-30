// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PQC} from "./lib/PQC.sol";

/// The threshold set: n ML-DSA-87 keys, any `threshold` of which must sign.
///
/// The same nodes hold the replicated shares of the TFHE decryption key (any two of three can decrypt, no single one
/// can), so they sign decryption results; they also re-run disputed operations and sign verdicts on challenges.
/// Keys are stored as keccak256 hashes; the 2592-byte keys travel in calldata and are checked against them.
contract FhishCommittee {
    bytes32[] public nodeKeyHash;
    uint8 public immutable threshold;

    error BadThreshold();
    error NotEnoughSigners(uint256 got, uint256 need);
    error LengthMismatch();
    error UnknownNode(uint8 index);
    error DuplicateNode(uint8 index);
    error WrongNodeKey(uint8 index);
    error BadNodeSignature(uint8 index);

    constructor(bytes32[] memory keyHashes, uint8 threshold_) {
        if (threshold_ == 0 || threshold_ > keyHashes.length || keyHashes.length > 255) revert BadThreshold();
        nodeKeyHash = keyHashes;
        threshold = threshold_;
    }

    function size() external view returns (uint256) {
        return nodeKeyHash.length;
    }

    /// Reverts unless at least `threshold` distinct nodes signed `digest` with ML-DSA-87. Returns the signer bitmap.
    function verifyQuorum(bytes32 digest, uint8[] calldata idx, bytes[] calldata pks, bytes[] calldata sigs)
        external
        view
        returns (uint256 signers)
    {
        if (idx.length != pks.length || idx.length != sigs.length) revert LengthMismatch();
        if (idx.length < threshold) revert NotEnoughSigners(idx.length, threshold);
        for (uint256 i = 0; i < idx.length; i++) {
            uint8 n = idx[i];
            if (n >= nodeKeyHash.length) revert UnknownNode(n);
            uint256 bit = uint256(1) << n;
            if (signers & bit != 0) revert DuplicateNode(n);
            signers |= bit;
            if (keccak256(pks[i]) != nodeKeyHash[n]) revert WrongNodeKey(n);
            if (!PQC.verifyDigest(pks[i], sigs[i], digest)) revert BadNodeSignature(n);
        }
    }
}
