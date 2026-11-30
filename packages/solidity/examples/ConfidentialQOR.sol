// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool, externalEuint64} from "../FHE.sol";
import {FhishApp} from "../FhishApp.sol";
import {FhishExecutor} from "../FhishExecutor.sol";
import {FhishDecryptionOracle} from "../FhishDecryptionOracle.sol";

/// cQOR: native QOR, wrapped into a balance nobody can read.
///
/// * wrap: send QOR; your encrypted balance grows by that amount (in micro-QOR, 6 decimals like `uqor`).
/// * confidentialTransfer: move an encrypted amount. If it exceeds your balance, nothing moves, and nobody, not even
///   the contract, learns which happened: `moved = select(amount <= balance, amount, 0)`.
/// * unwrap: ask for an amount back. The contract computes what can actually move, the committee threshold-decrypts
///   that single value, and the payout happens only against a k-of-n ML-DSA-87 signed, settlement-verified receipt.
///
/// Balances are euint64 handles; only the owner (and this contract) are allowed on them, and the owner reads them by
/// user decryption sealed to their ML-KEM-1024 key.
contract ConfidentialQOR is FhishApp {
    uint256 public constant UNIT = 1e12; // wei per micro-QOR
    string public constant name = "Confidential QOR";
    string public constant symbol = "cQOR";
    uint8 public constant decimals = 6;

    struct PendingUnwrap {
        address to;
        uint64 requested;
        bytes32 moved;
    }

    mapping(address => euint64) internal _balances;
    mapping(uint256 => PendingUnwrap) public pendingUnwraps;
    uint256 public wrappedWei;

    event Wrapped(address indexed account, uint64 units, bytes32 balance);
    event ConfidentialTransfer(address indexed from, address indexed to, bytes32 fromBalance, bytes32 toBalance);
    event UnwrapRequested(uint256 indexed requestId, address indexed account, uint64 requested, bytes32 moved);
    event Unwrapped(uint256 indexed requestId, address indexed account, uint64 requested, uint64 paid);

    error BadAmount();
    error UnknownUnwrap(uint256 requestId);
    error PayoutFailed();

    constructor(FhishExecutor executor_, FhishDecryptionOracle oracle_) FhishApp(executor_, oracle_) {}

    function balanceOf(address account) external view returns (bytes32) {
        return euint64.unwrap(_balances[account]);
    }

    function _balance(address account) internal returns (euint64 b) {
        b = _balances[account];
        if (!FHE.isInitialized(b)) b = FHE.asEuint64(0);
    }

    function _store(address account, euint64 b) internal {
        FHE.allowThis(b);
        FHE.allow(b, account);
        _balances[account] = b;
    }

    function wrap() external payable {
        // All wrapped units must fit into one encrypted balance after transfers consolidate them.
        if (msg.value == 0 || msg.value % UNIT != 0 || msg.value > uint256(type(uint64).max) * UNIT - wrappedWei) {
            revert BadAmount();
        }
        uint64 units = uint64(msg.value / UNIT);
        wrappedWei += msg.value;
        euint64 b = FHE.add(_balance(msg.sender), FHE.asEuint64(units));
        _store(msg.sender, b);
        emit Wrapped(msg.sender, units, euint64.unwrap(b));
    }

    function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        _transfer(msg.sender, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    /// Move an encrypted amount the caller already holds as a handle (for contracts such as SpendMandate). The caller
    /// must allow this token on the handle first; the same `select(amount <= balance, amount, 0)` rule applies.
    function confidentialTransferHandle(address to, bytes32 amount) external {
        require(FHE.isAllowed(euint64.wrap(amount), msg.sender), "amount ACL");
        _transfer(msg.sender, to, euint64.wrap(amount));
    }

    function _transfer(address from, address to, euint64 amount) internal {
        euint64 fromBal = _balance(from);
        ebool ok = FHE.le(amount, fromBal);
        euint64 moved = FHE.select(ok, amount, FHE.asEuint64(0));
        euint64 newFrom = FHE.sub(fromBal, moved);
        _store(from, newFrom);
        euint64 newTo = FHE.add(_balance(to), moved);
        _store(to, newTo);
        emit ConfidentialTransfer(from, to, euint64.unwrap(newFrom), euint64.unwrap(newTo));
    }

    function unwrap(uint64 units) external returns (uint256 requestId) {
        if (units == 0) revert BadAmount();
        euint64 bal = _balance(msg.sender);
        euint64 want = FHE.asEuint64(units);
        euint64 moved = FHE.select(FHE.le(want, bal), want, FHE.asEuint64(0));
        _store(msg.sender, FHE.sub(bal, moved));
        FHE.allowThis(moved);
        FHE.makePubliclyDecryptable(moved);
        requestId = oracle.requestDecryption(euint64.unwrap(moved), this.onUnwrap.selector);
        pendingUnwraps[requestId] = PendingUnwrap(msg.sender, units, euint64.unwrap(moved));
        emit UnwrapRequested(requestId, msg.sender, units, euint64.unwrap(moved));
    }

    /// Called by the oracle with the threshold-decrypted amount that actually moved (the requested amount, or 0).
    function onUnwrap(uint256 requestId, uint64 paid) external onlyOracle {
        PendingUnwrap memory p = pendingUnwraps[requestId];
        if (p.to == address(0)) revert UnknownUnwrap(requestId);
        delete pendingUnwraps[requestId];
        emit Unwrapped(requestId, p.to, p.requested, paid);
        if (paid > 0) {
            uint256 amount = uint256(paid) * UNIT;
            wrappedWei -= amount;
            (bool ok,) = p.to.call{value: amount}("");
            if (!ok) revert PayoutFailed();
        }
    }
}
