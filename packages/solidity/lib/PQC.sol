// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Calls QoreChain's PQC precompiles and fails loudly when they are not there.
///
/// An address missing from `active_static_precompiles` returns success with empty data, so a raw call would read
/// "no data" as a result. Every call here requires a full 32-byte (or ABI-sized) answer and reverts otherwise.
library PQC {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant MLDSA87_PUBKEY = 2592;
    uint256 internal constant MLDSA87_SIG = 4627;

    error PqcPrecompileNotActive(address precompile);

    function verify(bytes memory pubkey, bytes memory signature, bytes memory message) internal view returns (bool) {
        if (pubkey.length != MLDSA87_PUBKEY || signature.length != MLDSA87_SIG) return false;
        (bool ok, bytes memory ret) =
            VERIFY.staticcall(abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pubkey, signature, message));
        if (!ok || ret.length != 32) revert PqcPrecompileNotActive(VERIFY);
        return abi.decode(ret, (bool));
    }

    /// ML-DSA-87 over a 32-byte digest (how every Fhish attestation is signed).
    function verifyDigest(bytes memory pubkey, bytes memory signature, bytes32 digest) internal view returns (bool) {
        return verify(pubkey, signature, abi.encodePacked(digest));
    }

    function keyStatus(address account)
        internal
        view
        returns (bool registered, uint8 algorithmId, bytes memory pubkey, bool possessionProven)
    {
        (bool ok, bytes memory ret) = KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", account));
        if (!ok || ret.length < 128) revert PqcPrecompileNotActive(KEY_STATUS);
        return abi.decode(ret, (bool, uint8, bytes, bool));
    }
}
