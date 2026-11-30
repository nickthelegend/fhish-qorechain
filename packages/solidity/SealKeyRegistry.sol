// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PQC} from "./lib/PQC.sol";

/// Where decryption nodes find the key to seal a user's results to.
///
/// An account registers its QoreSeal recipient keys (ML-KEM-1024 plus the X25519 half of QoreSeal's hybrid mode)
/// and binds them to its ML-DSA-87 key with a signature checked by pqcVerify. With `requireChainPqcKey` set (on
/// QoreChain), that ML-DSA-87 key must also be the account's registered post-quantum key with a proven possession
/// (pqcKeyStatus), so the seal key is tied to the same identity the chain already trusts.
contract SealKeyRegistry {
    struct SealKey {
        bytes32 kemKeyHash;
        bytes32 x25519PublicKey;
        bytes32 mldsaKeyHash;
        uint64 registeredAt;
    }

    bool public immutable requireChainPqcKey;
    mapping(address => SealKey) public keys;

    event SealKeyRegistered(
        address indexed account, bytes mlkemPublicKey, bytes32 x25519PublicKey, bytes32 mldsaKeyHash
    );

    error BadKeyLength();
    error BadBinding();
    error NotTheChainKey(address account);

    constructor(bool requireChainPqcKey_) {
        requireChainPqcKey = requireChainPqcKey_;
    }

    function bindingDigest(address account, bytes32 kem, bytes32 x25519PublicKey) public view returns (bytes32) {
        return keccak256(abi.encode("FHISH_SEALKEY_V1", block.chainid, address(this), account, kem, x25519PublicKey));
    }

    function register(
        bytes calldata mlkemPublicKey,
        bytes32 x25519PublicKey,
        bytes calldata mldsaPublicKey,
        bytes calldata bindingSignature
    ) external {
        if (mlkemPublicKey.length != 1568 || mldsaPublicKey.length != PQC.MLDSA87_PUBKEY) revert BadKeyLength();
        bytes32 kem = keccak256(mlkemPublicKey);
        if (!PQC.verifyDigest(mldsaPublicKey, bindingSignature, bindingDigest(msg.sender, kem, x25519PublicKey))) {
            revert BadBinding();
        }
        bytes32 mldsaHash = keccak256(mldsaPublicKey);
        if (requireChainPqcKey) {
            (bool registered, uint8 alg, bytes memory pk, bool proven) = PQC.keyStatus(msg.sender);
            if (!registered || alg != 1 || !proven || keccak256(pk) != mldsaHash) revert NotTheChainKey(msg.sender);
        }
        keys[msg.sender] = SealKey(kem, x25519PublicKey, mldsaHash, uint64(block.number));
        emit SealKeyRegistered(msg.sender, mlkemPublicKey, x25519PublicKey, mldsaHash);
    }

    function kemKeyHash(address account) external view returns (bytes32) {
        return keys[account].kemKeyHash;
    }
}
