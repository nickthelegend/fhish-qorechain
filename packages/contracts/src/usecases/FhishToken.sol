// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, externalEuint64} from "../FHE.sol";
import {FhishApp} from "../FhishApp.sol";
import {FhishExecutor} from "../FhishExecutor.sol";
import {FhishDecryptionOracle} from "../FhishDecryptionOracle.sol";

interface IBackingAsset {
    function balanceOf(address) external view returns (uint256);
    function transferFrom(address, address, uint256) external returns (bool);
    function transfer(address, uint256) external returns (bool);
}

/// ERC-7984-style balances and operators with Fhish attestations and encrypted allowances.
contract FhishToken is FhishApp {
    enum Mode { Standalone, ERC20, Native }
    Mode public immutable mode;
    address public immutable issuer;
    address public immutable asset;
    uint256 public immutable unit; // raw underlying units per confidential base unit
    uint8 public immutable decimals;
    string public name;
    string public symbol;
    address public auditor;
    euint64 public confidentialTotalSupply;
    mapping(address => euint64) public confidentialBalanceOf;
    mapping(address => mapping(address => euint64)) public confidentialAllowance;
    mapping(address => mapping(address => uint48)) public operatorUntil;
    mapping(address => mapping(address => bool)) public viewers;
    mapping(bytes32 => bool) public movement;
    mapping(uint256 => address) public withdrawer;
    mapping(address => uint256) public claimable;
    uint64 public reserved;
    bool private entered;

    event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount);
    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event Approval(address indexed holder, address indexed spender, bytes32 allowance);
    event AuditorSet(address indexed auditor);
    event ViewGrant(address indexed holder, address indexed viewer, bool enabled);
    event ViewRequested(uint256 indexed requestId, address indexed subject, address indexed reader, bytes32 handle);
    event WithdrawalRequested(uint256 indexed id, address indexed account, bytes32 amount);
    event WithdrawalReady(uint256 indexed id, address indexed account, uint64 units);

    constructor(FhishExecutor ex, FhishDecryptionOracle or_, Mode mode_, address asset_, uint256 unit_,
        uint8 decimals_, string memory name_, string memory symbol_) FhishApp(ex, or_)
    {
        require(address(or_.executor()) == address(ex) && unit_ != 0 && unit_ <= type(uint256).max / type(uint64).max, "configuration");
        require(mode_ == Mode.ERC20 ? asset_.code.length != 0 : asset_ == address(0), "backing");
        mode = mode_;
        asset = asset_;
        unit = unit_;
        decimals = decimals_;
        name = name_;
        symbol = symbol_;
        issuer = msg.sender;
        confidentialTotalSupply = FHE.asEuint64(0);
    }

    modifier guarded() {
        require(!entered, "reentry");
        entered = true;
        _;
        entered = false;
    }

    function _registered(address account) internal view {
        require(account != address(0) && (account.code.length != 0 || oracle.sealKeys().kemKeyHash(account) != 0), "register seal key");
    }

    function _orZero(euint64 value) private returns (euint64) {
        return FHE.isInitialized(value) ? value : FHE.asEuint64(0);
    }

    function setOperator(address operator, uint48 until) external {
        operatorUntil[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || operatorUntil[holder][spender] > block.timestamp;
    }

    function approve(address spender, externalEuint64 amount, bytes calldata proof) external {
        require(spender != address(0), "zero spender");
        _setAllowance(msg.sender, spender, FHE.fromExternal(amount, proof));
    }

    function _setAllowance(address holder, address spender, euint64 amount) private {
        confidentialAllowance[holder][spender] = FHE.allow(FHE.allow(amount, holder), spender);
        emit Approval(holder, spender, FHE.toBytes32(amount));
    }

    function confidentialTransfer(address to, externalEuint64 amount, bytes calldata proof) external returns (euint64) {
        return _move(msg.sender, to, FHE.fromExternal(amount, proof));
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        require(FHE.isAllowed(amount, msg.sender), "amount ACL");
        return _move(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, externalEuint64 amount, bytes calldata proof) external returns (euint64) {
        return _move(from, to, FHE.fromExternal(amount, proof));
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64) {
        require(FHE.isAllowed(amount, msg.sender), "amount ACL");
        return _move(from, to, amount);
    }

    function _move(address from, address to, euint64 want) private returns (euint64 moved) {
        _registered(to);
        euint64 limit = confidentialAllowance[from][msg.sender];
        bool delegated = !isOperator(from, msg.sender);
        if (delegated) {
            require(FHE.isInitialized(limit), "no authorization");
            want = FHE.select(FHE.le(want, limit), want, FHE.asEuint64(0));
        }
        moved = _debit(from, want);
        if (delegated) _setAllowance(from, msg.sender, FHE.sub(limit, moved));
        _credit(to, moved); // read after debit, including a self-transfer
        _record(from, to, moved);
    }

    function _debit(address from, euint64 want) private returns (euint64 moved) {
        euint64 balance = _orZero(confidentialBalanceOf[from]);
        moved = FHE.select(FHE.le(want, balance), want, FHE.asEuint64(0));
        confidentialBalanceOf[from] = FHE.allow(FHE.sub(balance, moved), from);
    }

    function _credit(address to, euint64 amount) private {
        confidentialBalanceOf[to] = FHE.allow(FHE.add(_orZero(confidentialBalanceOf[to]), amount), to);
    }

    function _record(address from, address to, euint64 moved) private {
        if (from != address(0)) FHE.allow(moved, from);
        if (to != address(0)) FHE.allow(moved, to);
        FHE.allow(moved, msg.sender);
        movement[FHE.toBytes32(moved)] = true;
        emit ConfidentialTransfer(from, to, FHE.toBytes32(moved));
    }

    function privateMint(address to, externalEuint64 amount, bytes calldata proof) external {
        require(mode == Mode.Standalone && msg.sender == issuer, "issuer only");
        _registered(to);
        euint64 want = FHE.fromExternal(amount, proof);
        euint64 room = FHE.sub(FHE.asEuint64(type(uint64).max), confidentialTotalSupply);
        _mint(to, FHE.select(FHE.le(want, room), want, FHE.asEuint64(0)));
    }

    function _mint(address to, euint64 amount) private {
        confidentialTotalSupply = FHE.add(confidentialTotalSupply, amount);
        _credit(to, amount);
        _record(address(0), to, amount);
    }

    function privateBurn(externalEuint64 amount, bytes calldata proof) external {
        require(mode == Mode.Standalone, "standalone only");
        _burn(FHE.fromExternal(amount, proof));
    }

    function _burn(euint64 want) private returns (euint64 moved) {
        moved = _debit(msg.sender, want);
        confidentialTotalSupply = FHE.sub(confidentialTotalSupply, moved);
        _record(msg.sender, address(0), moved);
    }

    function _assetCall(bytes memory data) private {
        (bool ok, bytes memory result) = asset.call(data);
        require(ok && (result.length == 0 || abi.decode(result, (bool))), "asset transfer failed");
    }

    function wrap(address to, uint256 rawAmount) external payable guarded {
        _registered(to);
        if (mode == Mode.Native) {
            require(msg.value == rawAmount, "native value");
        } else {
            require(mode == Mode.ERC20 && msg.value == 0, "ERC20 only");
            uint256 beforeBalance = IBackingAsset(asset).balanceOf(address(this));
            _assetCall(abi.encodeCall(IBackingAsset.transferFrom, (msg.sender, address(this), rawAmount)));
            rawAmount = IBackingAsset(asset).balanceOf(address(this)) - beforeBalance;
        }
        uint256 units = rawAmount / unit;
        require(units > 0 && rawAmount % unit == 0 && units <= type(uint64).max, "unrepresentable deposit");
        reserved += uint64(units); // includes pending withdrawals until their payout
        _mint(to, FHE.asEuint64(uint64(units)));
    }

    function unwrap(externalEuint64 amount, bytes calldata proof) external returns (uint256 id) {
        require(mode != Mode.Standalone, "converter only");
        euint64 paid = _burn(FHE.fromExternal(amount, proof));
        FHE.makePubliclyDecryptable(paid);
        id = oracle.requestDecryption(FHE.toBytes32(paid), this.onWithdrawal.selector);
        withdrawer[id] = msg.sender;
        emit WithdrawalRequested(id, msg.sender, FHE.toBytes32(paid));
    }

    function onWithdrawal(uint256 id, uint64 paid) external onlyOracle {
        address account = withdrawer[id];
        require(account != address(0), "unknown withdrawal");
        delete withdrawer[id];
        claimable[account] += paid;
        emit WithdrawalReady(id, account, paid);
    }

    function collect(address payable to) external guarded {
        uint64 units = uint64(claimable[msg.sender]);
        require(to != address(0) && units != 0, "empty payout");
        delete claimable[msg.sender];
        reserved -= units;
        uint256 rawAmount = uint256(units) * unit;
        if (mode == Mode.Native) {
            (bool ok,) = to.call{value:rawAmount}("");
            require(ok, "native payout");
        } else {
            uint256 beforeBalance = IBackingAsset(asset).balanceOf(address(this));
            _assetCall(abi.encodeCall(IBackingAsset.transfer, (to, rawAmount)));
            require(beforeBalance - IBackingAsset(asset).balanceOf(address(this)) == rawAmount, "asset debit");
        }
    }

    function setAuditor(address next) external {
        require(msg.sender == issuer, "issuer only");
        if (next != address(0)) require(oracle.sealKeys().kemKeyHash(next) != 0, "register auditor");
        auditor = next;
        emit AuditorSet(next);
    }

    function grantView(address viewer, bool enabled) external {
        viewers[msg.sender][viewer] = enabled;
        emit ViewGrant(msg.sender, viewer, enabled);
    }

    function requestBalanceView(address holder) external returns (uint256 id) {
        require(msg.sender == auditor || msg.sender == holder || viewers[holder][msg.sender], "no view grant");
        return _requestView(holder, _orZero(confidentialBalanceOf[holder]));
    }

    function requestMovementAudit(bytes32 handle) external returns (uint256 id) {
        require(msg.sender == auditor && movement[handle], "no audit grant");
        return _requestView(address(0), euint64.wrap(handle));
    }

    function _requestView(address subject, euint64 value) private returns (uint256 id) {
        bytes32 handle = FHE.toBytes32(value);
        id = oracle.requestUserDecryptionFor(handle, msg.sender);
        emit ViewRequested(id, subject, msg.sender, handle);
    }
}
