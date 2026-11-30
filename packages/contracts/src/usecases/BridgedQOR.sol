// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BridgeEndpoint} from "./BridgeEndpoint.sol";
import {FhishToken} from "./FhishToken.sol";

/// Public ERC-20 bridge receipts, immediately wrapped on arrival. One unit represents one micro-QOR in escrow.
contract BridgedQOR is BridgeEndpoint {
    string public constant name = "Bridged QOR";
    string public constant symbol = "bQOR";
    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    FhishToken public wrapper;
    address public immutable governor;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed holder, address indexed spender, uint256 value);

    // Configure the converter after deployment, when the ERC-20's runtime code exists.
    constructor(uint256 chain, bytes32 keyHash) BridgeEndpoint(chain, keyHash) {
        governor = msg.sender;
    }

    function bindConverter(FhishToken converter) external {
        require(
            msg.sender == governor && address(wrapper) == address(0) && converter.asset() == address(this)
                && converter.unit() == 1,
            "invalid converter"
        );
        wrapper = converter;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        _approve(msg.sender, spender, amount);
        return true;
    }

    function _approve(address holder, address spender, uint256 amount) private {
        allowance[holder][spender] = amount;
        emit Approval(holder, spender, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 limit = allowance[from][msg.sender];
        if (limit != type(uint256).max) _approve(from, msg.sender, limit - amount);
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) private {
        require(to != address(0), "zero recipient");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }

    function _deliver(address recipient, uint64 units) internal override {
        require(wrapper.asset() == address(this) && wrapper.unit() == 1, "invalid converter");
        balanceOf[address(this)] += units;
        totalSupply += units;
        emit Transfer(address(0), address(this), units);
        _approve(address(this), address(wrapper), units);
        wrapper.wrap(recipient, units);
    }

    function returnToSource(address recipient, uint64 units) external {
        balanceOf[msg.sender] -= units;
        totalSupply -= units;
        emit Transfer(msg.sender, address(0), units);
        _out(recipient, units);
    }
}
