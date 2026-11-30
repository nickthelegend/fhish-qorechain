// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool, externalEuint64} from "../FHE.sol";
import {FhishApp} from "../FhishApp.sol";
import {FhishExecutor} from "../FhishExecutor.sol";
import {FhishDecryptionOracle} from "../FhishDecryptionOracle.sol";
import {ConfidentialQOR} from "./ConfidentialQOR.sol";

/// Mandate: an AI agent pays from a budget it cannot read.
///
/// The owner funds the mandate with cQOR and sets the spending limit as a ciphertext only the owner may decrypt. Each
/// payment the agent makes is `moved = select(amount <= remaining, amount, 0)`: over-limit payments move nothing, and
/// the agent's transaction succeeds either way, so an agent (or a prompt injection steering it) learns nothing about
/// the limit by probing. The owner decrypts what is left whenever they like.
contract SpendMandate is FhishApp {
    ConfidentialQOR public immutable token;
    address public immutable owner;
    address public immutable agent;
    euint64 internal _remaining;

    event Funded(uint256 weiAmount);
    event LimitSet(bytes32 remaining);
    event AgentPaid(address indexed to, bytes32 moved, bytes32 remaining);

    error OnlyOwner();
    error OnlyAgent();
    error NoLimit();

    constructor(FhishExecutor executor_, FhishDecryptionOracle oracle_, ConfidentialQOR token_, address owner_, address agent_)
        FhishApp(executor_, oracle_)
    {
        token = token_;
        owner = owner_;
        agent = agent_;
    }

    function remaining() external view returns (bytes32) {
        return euint64.unwrap(_remaining);
    }

    /// Wrap QOR into the mandate's own cQOR balance.
    function fund() external payable {
        if (msg.sender != owner) revert OnlyOwner();
        token.wrap{value: msg.value}();
        emit Funded(msg.value);
    }

    function setLimit(externalEuint64 limit, bytes calldata inputProof) external {
        if (msg.sender != owner) revert OnlyOwner();
        _remaining = FHE.fromExternal(limit, inputProof);
        FHE.allowThis(_remaining);
        FHE.allow(_remaining, owner);
        emit LimitSet(euint64.unwrap(_remaining));
    }

    function pay(address to, externalEuint64 amount, bytes calldata inputProof) external {
        if (msg.sender != agent) revert OnlyAgent();
        if (!FHE.isInitialized(_remaining)) revert NoLimit();
        euint64 want = FHE.fromExternal(amount, inputProof);
        ebool ok = FHE.le(want, _remaining);
        euint64 moved = FHE.select(ok, want, FHE.asEuint64(0));
        _remaining = FHE.sub(_remaining, moved);
        FHE.allowThis(_remaining);
        FHE.allow(_remaining, owner);
        FHE.allow(moved, address(token));
        FHE.allow(moved, owner);
        token.confidentialTransferHandle(to, FHE.toBytes32(moved));
        emit AgentPaid(to, FHE.toBytes32(moved), euint64.unwrap(_remaining));
    }

    receive() external payable {}
}
