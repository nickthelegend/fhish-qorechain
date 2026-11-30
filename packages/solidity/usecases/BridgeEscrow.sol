// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BridgeEndpoint} from "./BridgeEndpoint.sol";

contract BridgeEscrow is BridgeEndpoint {
    uint256 public constant UNIT = 1e12;
    mapping(address => uint256) public released;
    constructor(uint256 chain, bytes32 keyHash) BridgeEndpoint(chain, keyHash) {}

    function lock(address recipient) external payable {
        require(msg.value % UNIT == 0 && msg.value / UNIT <= type(uint64).max, "unrepresentable deposit");
        _out(recipient, uint64(msg.value / UNIT));
    }

    function _deliver(address recipient, uint64 units) internal override {
        released[recipient] += uint256(units) * UNIT;
    }

    function collect(address payable to) external {
        uint256 value = released[msg.sender];
        require(value != 0 && to != address(0), "empty release");
        delete released[msg.sender];
        (bool ok,) = to.call{value: value}("");
        require(ok, "release failed");
    }
}
