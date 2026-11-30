// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

/// SpendMandate with a total budget, a per-payment ceiling and an independent budget for each payee.
contract ExampleMandate is TokenApp {
    address public immutable owner;
    address public immutable agent;
    euint64 public remaining;
    euint64 public perPayment;
    mapping(address => euint64) public payeeRemaining;

    constructor(FhishToken payment, address agent_) TokenApp(payment) {
        require(agent_ != address(0), "agent");
        owner = msg.sender;
        agent = agent_;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "owner only");
        _;
    }

    function configure(Input calldata total, Input calldata perTx) external onlyOwner {
        remaining = FHE.allow(_input(total), owner);
        perPayment = FHE.allow(_input(perTx), owner);
    }

    function setPayee(address to, Input calldata limit) external onlyOwner {
        require(to != address(this), "self payment");
        payeeRemaining[to] = FHE.allow(_input(limit), owner);
    }

    function pay(address to, Input calldata amount) external {
        require(
            msg.sender == agent && FHE.isInitialized(remaining) && FHE.isInitialized(payeeRemaining[to]),
            "agent or mandate"
        );
        euint64 want = _input(amount);
        euint64 zero = _zero();
        want = FHE.select(FHE.le(want, perPayment), want, zero);
        want = FHE.select(FHE.le(want, payeeRemaining[to]), want, zero);
        want = FHE.select(FHE.le(want, remaining), want, zero);
        euint64 paid = _send(token, to, want);
        remaining = FHE.allow(FHE.sub(remaining, paid), owner);
        payeeRemaining[to] = FHE.allow(FHE.sub(payeeRemaining[to], paid), owner);
    }

    function reclaim(Input calldata amount) external onlyOwner {
        _send(token, owner, _input(amount));
    }
}
