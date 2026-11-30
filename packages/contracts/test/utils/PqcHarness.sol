// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";

Vm constant VM = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

/// Test harness etched at 0x…0a01: answers pqcVerify with a REAL ML-DSA-87 verification (the qorechain-pqc library over FFI).
/// It stands in for QoreChain's native precompile, which forge's EVM does not have. Never returns a canned answer.
contract PqcVerifyFfi {
    fallback(bytes calldata data) external returns (bytes memory) {
        (bytes memory pk, bytes memory sig, bytes memory msg_) = abi.decode(data[4:], (bytes, bytes, bytes));
        string[] memory cmd = new string[](6);
        cmd[0] = "node";
        cmd[1] = "test/ffi/pqc.mjs";
        cmd[2] = "verify";
        cmd[3] = VM.toString(pk);
        cmd[4] = VM.toString(sig);
        cmd[5] = VM.toString(msg_);
        return VM.ffi(cmd);
    }
}

/// Test harness etched at 0x…0a02: a registry standing in for the native MsgRegisterPQCKey records.
contract PqcKeyStatusHarness {
    mapping(address => bytes) public key;

    function set(address account, bytes calldata pk) external {
        key[account] = pk;
    }

    fallback(bytes calldata data) external returns (bytes memory) {
        address account = abi.decode(data[4:], (address));
        bytes memory pk = key[account];
        return abi.encode(pk.length > 0, uint8(pk.length > 0 ? 1 : 0), pk, pk.length > 0);
    }
}

library Pqc {
    address constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    function install() internal {
        VM.etch(VERIFY, address(new PqcVerifyFfi()).code);
        VM.etch(KEY_STATUS, address(new PqcKeyStatusHarness()).code);
    }

    function pk(uint256 seed) internal returns (bytes memory) {
        string[] memory cmd = new string[](4);
        cmd[0] = "node";
        cmd[1] = "test/ffi/pqc.mjs";
        cmd[2] = "pk";
        cmd[3] = VM.toString(bytes32(seed));
        return abi.decode(VM.ffi(cmd), (bytes));
    }

    function sign(uint256 seed, bytes32 digest) internal returns (bytes memory) {
        string[] memory cmd = new string[](5);
        cmd[0] = "node";
        cmd[1] = "test/ffi/pqc.mjs";
        cmd[2] = "sign";
        cmd[3] = VM.toString(bytes32(seed));
        cmd[4] = VM.toString(abi.encodePacked(digest));
        return abi.decode(VM.ffi(cmd), (bytes));
    }
}

/// Sorted-pair Merkle tree, the same construction the coprocessor uses (OpenZeppelin convention, odd node promoted).
library Merkle {
    function hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }

    function root(bytes32[] memory leaves) internal pure returns (bytes32) {
        bytes32[] memory level = leaves;
        while (level.length > 1) {
            bytes32[] memory next = new bytes32[]((level.length + 1) / 2);
            for (uint256 i = 0; i < level.length; i += 2) {
                next[i / 2] = i + 1 < level.length ? hashPair(level[i], level[i + 1]) : level[i];
            }
            level = next;
        }
        return level[0];
    }

    function proof(bytes32[] memory leaves, uint256 index) internal pure returns (bytes32[] memory out) {
        bytes32[] memory tmp = new bytes32[](32);
        uint256 n = 0;
        bytes32[] memory level = leaves;
        while (level.length > 1) {
            if (index % 2 == 1) tmp[n++] = level[index - 1];
            else if (index + 1 < level.length) tmp[n++] = level[index + 1];
            bytes32[] memory next = new bytes32[]((level.length + 1) / 2);
            for (uint256 i = 0; i < level.length; i += 2) {
                next[i / 2] = i + 1 < level.length ? hashPair(level[i], level[i + 1]) : level[i];
            }
            level = next;
            index /= 2;
        }
        out = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            out[i] = tmp[i];
        }
    }
}
