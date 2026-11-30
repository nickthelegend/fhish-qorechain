// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// QoreChain's post-quantum precompiles (docs.qorechain.io, EVM Precompiles). Active on qorechain-diana since
/// 27 Oct 2026 (governance proposal 21); not active on mainnet. Addresses are written in lower case.
interface IQorePQC {
    /// ML-DSA-87 verification: 2592-byte public key, 4627-byte signature, raw message. 25,000 gas + 8 per input byte.
    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message)
        external
        view
        returns (bool valid);

    /// The account's registered post-quantum key. A contract that trusts the key must check `possessionProven`.
    function pqcKeyStatus(address account)
        external
        view
        returns (bool registered, uint8 algorithmId, bytes memory pubkey, bool possessionProven);
}
