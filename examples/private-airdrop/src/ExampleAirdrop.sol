// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

contract ExampleAirdrop is TokenApp {
    address public immutable sponsor;
    mapping(address => euint64) public allocation;
    mapping(address => bool) public claimed;

    constructor(FhishToken payment) TokenApp(payment) {
        sponsor = msg.sender;
    }

    function allocate(address recipient, Input calldata amount) external {
        require(
            msg.sender == sponsor && recipient != address(0) && !FHE.isInitialized(allocation[recipient]),
            "invalid allocation"
        );
        allocation[recipient] = FHE.allow(_pull(token, sponsor, address(this), _input(amount)), recipient);
    }

    function claim() external {
        require(!claimed[msg.sender] && FHE.isInitialized(allocation[msg.sender]), "no claim");
        claimed[msg.sender] = true;
        _send(token, msg.sender, allocation[msg.sender]);
    }
}
