// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ebool, euint64, externalEuint64} from "../FHE.sol";
import {FhishExecutor} from "../FhishExecutor.sol";
import {CompatRuntime, CompatRuntimeAddress} from "./CompatRuntime.sol";

type sharedEuint64 is bytes32;
type sharedEbool is bytes32;

/// Source adapters for the pinned ERC7984, fhEVM and CoFHE applications.
library FHE {
    error InvalidInputType();
    error InvalidDecryptionReceipt();

    function runtime() internal pure returns (CompatRuntime) {
        return CompatRuntime(address(CompatRuntimeAddress));
    }

    function fromExternal(externalEuint64 input, bytes memory proof) internal returns (euint64) {
        bytes32 h = externalEuint64.unwrap(input);
        FhishExecutor ex = runtime().executor();
        if (ex.typeOf(h) != 5) revert InvalidInputType();
        h = ex.verifyInput(h, msg.sender, proof);
        ex.allow(h, address(runtime()));
        return euint64.wrap(h);
    }

    function asEuint64(externalEuint64 input, bytes memory proof) internal returns (euint64) {
        return fromExternal(input, proof);
    }

    function asEuint64(uint64 value) internal returns (euint64) {
        return euint64.wrap(runtime().constantValue(value, 5));
    }

    function asEbool(bool value) internal returns (ebool) {
        return ebool.wrap(runtime().constantValue(value ? 1 : 0, 0));
    }

    function add(euint64 a, euint64 b) internal returns (euint64) {
        return euint64.wrap(runtime().binary(FhishExecutor.Op.Add, euint64.unwrap(a), euint64.unwrap(b)));
    }

    function sub(euint64 a, euint64 b) internal returns (euint64) {
        return euint64.wrap(runtime().binary(FhishExecutor.Op.Sub, euint64.unwrap(a), euint64.unwrap(b)));
    }

    function le(euint64 a, euint64 b) internal returns (ebool) {
        return ebool.wrap(runtime().binary(FhishExecutor.Op.Le, euint64.unwrap(a), euint64.unwrap(b)));
    }

    function ge(euint64 a, euint64 b) internal returns (ebool) { return le(b, a); }
    function gte(euint64 a, euint64 b) internal returns (ebool) { return ge(a, b); }
    function lte(euint64 a, euint64 b) internal returns (ebool) { return le(a, b); }

    function eq(euint64 a, euint64 b) internal returns (ebool) {
        return ebool.wrap(runtime().binary(FhishExecutor.Op.Eq, euint64.unwrap(a), euint64.unwrap(b)));
    }
    function eq(euint64 a, uint64 b) internal returns (ebool) { return eq(a, asEuint64(b)); }

    function select(ebool cond, euint64 yes, euint64 no) internal returns (euint64) {
        return euint64.wrap(runtime().selectValue(ebool.unwrap(cond), euint64.unwrap(yes), euint64.unwrap(no)));
    }

    function min(euint64 a, euint64 b) internal returns (euint64) { return select(le(a, b), a, b); }
    function unwrap(euint64 a) internal pure returns (bytes32) { return euint64.unwrap(a); }
    function isInitialized(euint64 a) internal pure returns (bool) { return unwrap(a) != 0; }
    function isInitialized(ebool a) internal pure returns (bool) { return ebool.unwrap(a) != 0; }
    function isAllowed(euint64 a, address who) internal view returns (bool) { return runtime().isAllowed(unwrap(a), who); }
    function isAllowed(ebool a, address who) internal view returns (bool) { return runtime().isAllowed(ebool.unwrap(a), who); }

    function allow(euint64 a, address who) internal returns (euint64) {
        runtime().allow(unwrap(a), who, true);
        return a;
    }
    function allowThis(euint64 a) internal returns (euint64) { return allow(a, address(this)); }
    function allowTransient(euint64 a, address who) internal returns (euint64) {
        runtime().allow(unwrap(a), who, false);
        return a;
    }

    function shareEuint64(euint64 a, address who) internal returns (sharedEuint64) {
        runtime().share(unwrap(a), who);
        return sharedEuint64.wrap(unwrap(a));
    }
    function receiveEuint64Param(sharedEuint64 a) internal returns (euint64) { return receiveEuint64FromCall(a, msg.sender); }
    function receiveEuint64FromCall(sharedEuint64 a, address callee) internal returns (euint64) {
        bytes32 h = sharedEuint64.unwrap(a);
        runtime().receiveShare(h, callee);
        return euint64.wrap(h);
    }
    function receiveEboolFromCall(sharedEbool a, address callee) internal returns (ebool) {
        bytes32 h = sharedEbool.unwrap(a);
        runtime().receiveShare(h, callee);
        return ebool.wrap(h);
    }

    function makePubliclyDecryptable(euint64 a) internal returns (euint64) { runtime().makePublic(unwrap(a)); return a; }
    function allowPublic(euint64 a) internal returns (euint64) { return makePubliclyDecryptable(a); }

    /// Fhish wire format: one 32-byte oracle request ID per handle, in order.
    function checkSignatures(bytes32[] memory handles, bytes memory clear, bytes memory proof) internal view {
        if (handles.length == 0 || proof.length != 32 * handles.length || clear.length != proof.length) revert InvalidDecryptionReceipt();
        for (uint256 i; i < handles.length; ++i) {
            uint256 id;
            uint256 value;
            assembly ("memory-safe") {
                let offset := mul(add(i, 1), 32)
                id := mload(add(proof, offset))
                value := mload(add(clear, offset))
            }
            if (!runtime().matchesReceipt(handles[i], value, id)) revert InvalidDecryptionReceipt();
        }
    }

    function verifyDecryptResultSafe(euint64 a, uint64 value, bytes memory proof) internal view returns (bool) {
        return proof.length == 32 && runtime().matchesReceipt(unwrap(a), value, abi.decode(proof, (uint256)));
    }
}
