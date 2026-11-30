// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {FHE, euint64} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

/// An irrevocable bequest of encrypted token units, payable once after a block deadline.
contract PrivateInheritance is TokenApp {
    address public immutable owner;
    address public immutable heir;
    uint256 public immutable unlockBlock;
    euint64 public bequest;
    bool public claimed;

    constructor(FhishToken payment, address heir_, uint256 unlock) TokenApp(payment) {
        require(heir_ != address(0) && unlock > block.number, "invalid bequest");
        owner = msg.sender;
        heir = heir_;
        unlockBlock = unlock;
    }

    function fund(Input calldata amount) external {
        require(msg.sender == owner && !FHE.isInitialized(bequest), "cannot fund");
        bequest = FHE.allow(_pull(token, owner, address(this), _input(amount)), owner);
    }

    function claim() external {
        require(
            msg.sender == heir && block.number >= unlockBlock && FHE.isInitialized(bequest) && !claimed, "cannot claim"
        );
        claimed = true;
        _send(token, heir, bequest);
    }
}
