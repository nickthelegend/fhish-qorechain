// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishExecutor} from "../FhishExecutor.sol";
import {FhishDecryptionOracle} from "../FhishDecryptionOracle.sol";

/// Link this symbol to the deployed CompatRuntime. All consumers on the same network
/// must share its EIP-1153 storage for grants to survive a call between contracts.
library CompatRuntimeAddress {}

contract CompatRuntime {
    FhishExecutor public immutable executor;
    FhishDecryptionOracle public immutable oracle;
    mapping(bytes32 => uint256) public publicRequestPlusOne;

    error AccessDenied(bytes32 handle, address account);
    error UnexpectedSharer();
    error UnsupportedOperation();

    constructor(FhishDecryptionOracle oracle_) {
        oracle = oracle_;
        executor = oracle_.executor();
    }

    function permission(bytes32 handle, address account) private pure returns (bytes32) {
        return keccak256(abi.encode("fhish.compat.transient", handle, account));
    }

    function isAllowed(bytes32 handle, address account) public view returns (bool) {
        bytes32 slot = permission(handle, account);
        bool allowed;
        assembly ("memory-safe") { allowed := tload(slot) }
        return allowed || executor.isAllowed(handle, account);
    }

    function requireAccess(bytes32 handle) private view {
        if (!isAllowed(handle, msg.sender)) revert AccessDenied(handle, msg.sender);
    }

    function grant(bytes32 handle, address account) private {
        bytes32 slot = permission(handle, account);
        assembly ("memory-safe") { tstore(slot, 1) }
    }

    function allow(bytes32 handle, address account, bool persistent) external {
        requireAccess(handle);
        if (persistent) executor.allow(handle, account);
        else grant(handle, account);
    }

    function share(bytes32 handle, address receiver) external {
        requireAccess(handle);
        grant(handle, receiver);
        bytes32 slot = keccak256(abi.encode("fhish.compat.sharer", handle, receiver));
        assembly ("memory-safe") { tstore(slot, caller()) }
    }

    function receiveShare(bytes32 handle, address expected) external {
        bytes32 slot = keccak256(abi.encode("fhish.compat.sharer", handle, msg.sender));
        address sharer;
        assembly ("memory-safe") { sharer := tload(slot) tstore(slot, 0) }
        if (sharer == address(0) || sharer != expected) revert UnexpectedSharer();
    }

    function constantValue(uint64 value, uint8 ty) external returns (bytes32 handle) {
        handle = executor.trivialEncrypt(value, ty);
        grant(handle, msg.sender);
    }

    function operand(bytes32 handle, uint8 ty) private returns (bytes32) {
        if (handle == 0) return executor.trivialEncrypt(0, ty);
        requireAccess(handle);
        return handle;
    }

    function binary(FhishExecutor.Op op, bytes32 lhs, bytes32 rhs) external returns (bytes32 result) {
        bytes32 a = operand(lhs, 5);
        bytes32 b = operand(rhs, 5);
        if (op == FhishExecutor.Op.Add) result = executor.add(a, b);
        else if (op == FhishExecutor.Op.Sub) result = executor.sub(a, b);
        else if (op == FhishExecutor.Op.Eq) result = executor.eq(a, b);
        else if (op == FhishExecutor.Op.Le) result = executor.le(a, b);
        else revert UnsupportedOperation();
        grant(result, msg.sender);
    }

    function selectValue(bytes32 cond, bytes32 yes, bytes32 no) external returns (bytes32 result) {
        result = executor.select(operand(cond, 0), operand(yes, 5), operand(no, 5));
        grant(result, msg.sender);
    }

    function makePublic(bytes32 handle) external {
        requireAccess(handle);
        if (publicRequestPlusOne[handle] == 0) {
            executor.makePubliclyDecryptable(handle);
            publicRequestPlusOne[handle] = oracle.requestDecryption(handle, this.onDecrypted.selector) + 1;
        }
    }

    function onDecrypted(uint256, uint64) external view {
        require(msg.sender == address(oracle));
    }

    function matchesReceipt(bytes32 handle, uint256 value, uint256 requestId) external view returns (bool) {
        (bytes32 actual, uint64 opened,,,,, uint64 settledAt,) = oracle.receipts(requestId);
        return settledAt != 0 && actual == handle && opened == value;
    }
}
