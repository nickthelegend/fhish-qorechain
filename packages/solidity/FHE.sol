// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishExecutor} from "./FhishExecutor.sol";

/// Encrypted types. Each wraps a handle; the ciphertext itself lives with the coprocessor.
type euint64 is bytes32;
type ebool is bytes32;
/// A user-supplied input handle, accepted only with the coprocessor's ML-DSA-87 input attestation.
type externalEuint64 is bytes32;
type externalEbool is bytes32;

/// Solidity API for encrypted computation, shaped after Zama's fhevm `FHE` library so fhevm-style contracts port
/// with few changes: `FHE.add`, `FHE.sub`, `FHE.mul` (by a public scalar), `FHE.le`, `FHE.select`, `FHE.max`, `FHE.eq`, `FHE.asEuint64`,
/// `FHE.fromExternal`, `FHE.allow`, `FHE.allowThis`, `FHE.isAllowed`, `FHE.makePubliclyDecryptable`.
///
/// A contract points the library at an executor once (`FhishApp`'s constructor does it). The executor address is
/// kept in an ERC-7201-style storage slot of the calling contract.
library FHE {
    /// keccak256(abi.encode(uint256(keccak256("fhish.storage.config")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant CONFIG_SLOT = 0xba579a85b77333168b91bb6bc4793f1aa5c8b21227cfee096c69bb8605df6500;

    error ExecutorNotSet();

    function setExecutor(address ex) internal {
        bytes32 slot = CONFIG_SLOT;
        assembly ("memory-safe") {
            sstore(slot, ex)
        }
    }

    function executor() internal view returns (FhishExecutor ex) {
        bytes32 slot = CONFIG_SLOT;
        assembly ("memory-safe") {
            ex := sload(slot)
        }
        if (address(ex) == address(0)) revert ExecutorNotSet();
    }

    // ---- constants and inputs

    function asEuint64(uint64 value) internal returns (euint64) {
        return euint64.wrap(executor().trivialEncrypt(value, 5));
    }

    function asEbool(bool value) internal returns (ebool) {
        return ebool.wrap(executor().trivialEncrypt(value ? 1 : 0, 0));
    }

    function fromExternal(externalEuint64 input, bytes calldata inputProof) internal returns (euint64) {
        if (uint8(uint256(externalEuint64.unwrap(input)) >> 8) != 5) revert FhishExecutor.WrongType(externalEuint64.unwrap(input), 5);
        return euint64.wrap(executor().verifyInput(externalEuint64.unwrap(input), msg.sender, inputProof));
    }

    function fromExternal(externalEbool input, bytes calldata inputProof) internal returns (ebool) {
        if (uint8(uint256(externalEbool.unwrap(input)) >> 8) != 0) revert FhishExecutor.WrongType(externalEbool.unwrap(input), 0);
        return ebool.wrap(executor().verifyInput(externalEbool.unwrap(input), msg.sender, inputProof));
    }

    // ---- arithmetic and comparison

    function add(euint64 a, euint64 b) internal returns (euint64) {
        return euint64.wrap(executor().add(euint64.unwrap(a), euint64.unwrap(b)));
    }

    function sub(euint64 a, euint64 b) internal returns (euint64) {
        return euint64.wrap(executor().sub(euint64.unwrap(a), euint64.unwrap(b)));
    }

    function le(euint64 a, euint64 b) internal returns (ebool) {
        return ebool.wrap(executor().le(euint64.unwrap(a), euint64.unwrap(b)));
    }

    function eq(euint64 a, euint64 b) internal returns (ebool) {
        return ebool.wrap(executor().eq(euint64.unwrap(a), euint64.unwrap(b)));
    }

    function max(euint64 a, euint64 b) internal returns (euint64) {
        return euint64.wrap(executor().max(euint64.unwrap(a), euint64.unwrap(b)));
    }

    /// a * k for a public scalar k (wrapping).
    function mul(euint64 a, uint64 k) internal returns (euint64) {
        return euint64.wrap(executor().mulScalar(euint64.unwrap(a), k));
    }

    function select(ebool cond, euint64 ifTrue, euint64 ifFalse) internal returns (euint64) {
        return euint64.wrap(executor().select(ebool.unwrap(cond), euint64.unwrap(ifTrue), euint64.unwrap(ifFalse)));
    }

    // ---- access control

    function isInitialized(euint64 v) internal pure returns (bool) {
        return euint64.unwrap(v) != bytes32(0);
    }

    function allow(euint64 v, address account) internal returns (euint64) {
        executor().allow(euint64.unwrap(v), account);
        return v;
    }

    function allowThis(euint64 v) internal returns (euint64) {
        executor().allow(euint64.unwrap(v), address(this));
        return v;
    }

    function allow(ebool v, address account) internal returns (ebool) {
        executor().allow(ebool.unwrap(v), account);
        return v;
    }

    function isAllowed(euint64 v, address account) internal view returns (bool) {
        return executor().isAllowed(euint64.unwrap(v), account);
    }

    function makePubliclyDecryptable(euint64 v) internal returns (euint64) {
        executor().makePubliclyDecryptable(euint64.unwrap(v));
        return v;
    }

    function makePubliclyDecryptable(ebool v) internal returns (ebool) {
        executor().makePubliclyDecryptable(ebool.unwrap(v));
        return v;
    }

    function toBytes32(euint64 v) internal pure returns (bytes32) {
        return euint64.unwrap(v);
    }

    function toBytes32(ebool v) internal pure returns (bytes32) {
        return ebool.unwrap(v);
    }
}
