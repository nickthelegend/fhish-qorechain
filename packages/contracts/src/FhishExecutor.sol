// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PQC} from "./lib/PQC.sol";

/// The on-chain half of the Fhish coprocessor.
///
/// Contracts never see ciphertexts. Each FHE operation is recorded here symbolically: the executor derives a result
/// handle, appends the operation to a hash chain (`accAt`) and emits `FheOp`. The off-chain coprocessor evaluates the
/// operation with TFHE on the matching ciphertexts and later commits the result digests in an ML-DSA-87 signed batch
/// (`FhishSettlement`). The hash chain binds every batch to the exact sequence of operations it claims to cover.
///
/// Handles are bytes32: a hash with byte 30 = type (0 ebool, 5 euint64, as in fhevm) and byte 31 = version 1.
/// Access control: whoever an operation runs for is allowed on its result; allowed accounts can allow others.
contract FhishExecutor {
    enum Op {
        Add,
        Sub,
        Le,
        Select,
        Max,
        Eq,
        Trivial,
        Input,
        MulScalar
    }

    uint8 public constant T_BOOL = 0;
    uint8 public constant T_UINT64 = 5;
    uint8 public constant HANDLE_VERSION = 1;

    /// keccak256 of the coprocessor's ML-DSA-87 public key: it signs input attestations here and batches in settlement.
    bytes32 public immutable coprocessorKeyHash;

    uint64 public seq;
    mapping(uint64 => bytes32) public accAt;
    mapping(bytes32 => uint64) public producedBy;
    mapping(bytes32 => mapping(address => bool)) internal _acl;
    mapping(bytes32 => bool) public publicDecryptable;

    event FheOp(
        uint64 indexed seq, uint8 op, bytes32 a, bytes32 b, bytes32 c, bytes32 indexed result, address indexed caller, bytes32 acc
    );
    event Allowed(bytes32 indexed handle, address indexed account, address indexed by);
    event MadePubliclyDecryptable(bytes32 indexed handle, address indexed by);

    error UnknownHandle(bytes32 handle);
    error WrongType(bytes32 handle, uint8 want);
    error NotAllowed(bytes32 handle, address account);
    error BadInputHandle();
    error BadCoprocessorKey();
    error BadInputSignature();

    constructor(bytes32 coprocessorKeyHash_) {
        coprocessorKeyHash = coprocessorKeyHash_;
    }

    // ------------------------------------------------------------------ handles

    function typeOf(bytes32 h) public pure returns (uint8) {
        return uint8(uint256(h) >> 8);
    }

    function _withType(bytes32 h, uint8 t) internal pure returns (bytes32) {
        return (h & ~bytes32(uint256(0xffff))) | bytes32((uint256(t) << 8) | HANDLE_VERSION);
    }

    function inputHandleOf(bytes32 ctDigest, address user, address app, uint8 t) public view returns (bytes32) {
        return _withType(keccak256(abi.encode("fhish-input", block.chainid, address(this), ctDigest, user, app)), t);
    }

    function inputAttestationDigest(bytes32 inputHandle, bytes32 ctDigest, address user, address app)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode("FHISH_INPUT_V1", block.chainid, address(this), inputHandle, ctDigest, user, app));
    }

    // ------------------------------------------------------------------ ops

    function _need(bytes32 h, uint8 t) internal view {
        if (producedBy[h] == 0) revert UnknownHandle(h);
        if (typeOf(h) != t) revert WrongType(h, t);
        if (!_acl[h][msg.sender]) revert NotAllowed(h, msg.sender);
    }

    function _record(Op op, bytes32 a, bytes32 b, bytes32 c, uint8 t) internal returns (bytes32 r) {
        uint64 s = ++seq;
        r = _withType(keccak256(abi.encode(block.chainid, address(this), s, op, a, b, c)), t);
        bytes32 acc = keccak256(abi.encode(accAt[s - 1], s, op, a, b, c, r));
        accAt[s] = acc;
        producedBy[r] = s;
        _acl[r][msg.sender] = true;
        emit FheOp(s, uint8(op), a, b, c, r, msg.sender, acc);
    }

    function add(bytes32 a, bytes32 b) external returns (bytes32) {
        _need(a, T_UINT64);
        _need(b, T_UINT64);
        return _record(Op.Add, a, b, 0, T_UINT64);
    }

    /// Wrapping subtraction (mod 2^64), as in tfhe-rs.
    function sub(bytes32 a, bytes32 b) external returns (bytes32) {
        _need(a, T_UINT64);
        _need(b, T_UINT64);
        return _record(Op.Sub, a, b, 0, T_UINT64);
    }

    function le(bytes32 a, bytes32 b) external returns (bytes32) {
        _need(a, T_UINT64);
        _need(b, T_UINT64);
        return _record(Op.Le, a, b, 0, T_BOOL);
    }

    function eq(bytes32 a, bytes32 b) external returns (bytes32) {
        _need(a, T_UINT64);
        _need(b, T_UINT64);
        return _record(Op.Eq, a, b, 0, T_BOOL);
    }

    function max(bytes32 a, bytes32 b) external returns (bytes32) {
        _need(a, T_UINT64);
        _need(b, T_UINT64);
        return _record(Op.Max, a, b, 0, T_UINT64);
    }

    /// a * k for a public scalar k (wrapping, mod 2^64): enough for quantized linear models.
    function mulScalar(bytes32 a, uint64 k) external returns (bytes32) {
        _need(a, T_UINT64);
        return _record(Op.MulScalar, a, bytes32(uint256(k)), 0, T_UINT64);
    }

    /// cond ? ifTrue : ifFalse
    function select(bytes32 cond, bytes32 ifTrue, bytes32 ifFalse) external returns (bytes32) {
        _need(cond, T_BOOL);
        _need(ifTrue, T_UINT64);
        _need(ifFalse, T_UINT64);
        return _record(Op.Select, cond, ifTrue, ifFalse, T_UINT64);
    }

    /// A public constant as a ciphertext (a trivial TFHE encryption: anyone can recompute it).
    function trivialEncrypt(uint64 value, uint8 t) external returns (bytes32) {
        if (t != T_UINT64 && t != T_BOOL) revert WrongType(0, t);
        return _record(Op.Trivial, bytes32(uint256(t == T_BOOL ? (value == 0 ? 0 : 1) : value)), bytes32(uint256(t)), 0, t);
    }

    /// A user's encrypted input. The coprocessor received the ciphertext off chain, expanded it under the network's
    /// public key and signed (with ML-DSA-87) that `ctDigest` belongs to `user` calling app `msg.sender`.
    /// proof = abi.encode(bytes32 ctDigest, bytes coprocessorPubkey, bytes signature)
    function verifyInput(bytes32 inputHandle, address user, bytes calldata proof) external returns (bytes32) {
        (bytes32 ctDigest, bytes memory pk, bytes memory sig) = abi.decode(proof, (bytes32, bytes, bytes));
        uint8 t = typeOf(inputHandle);
        if (inputHandle != inputHandleOf(ctDigest, user, msg.sender, t)) revert BadInputHandle();
        if (keccak256(pk) != coprocessorKeyHash) revert BadCoprocessorKey();
        if (!PQC.verifyDigest(pk, sig, inputAttestationDigest(inputHandle, ctDigest, user, msg.sender))) {
            revert BadInputSignature();
        }
        return _record(Op.Input, ctDigest, bytes32(uint256(uint160(user))), inputHandle, t);
    }

    // ------------------------------------------------------------------ access control

    function isAllowed(bytes32 h, address account) external view returns (bool) {
        return _acl[h][account];
    }

    function allow(bytes32 h, address account) external {
        if (!_acl[h][msg.sender]) revert NotAllowed(h, msg.sender);
        _acl[h][account] = true;
        emit Allowed(h, account, msg.sender);
    }

    function makePubliclyDecryptable(bytes32 h) external {
        if (!_acl[h][msg.sender]) revert NotAllowed(h, msg.sender);
        publicDecryptable[h] = true;
        emit MadePubliclyDecryptable(h, msg.sender);
    }
}
