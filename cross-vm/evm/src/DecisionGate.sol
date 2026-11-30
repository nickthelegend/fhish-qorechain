// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IScore {
    function applications(uint256 id)
        external
        view
        returns (address applicant, bytes32 score, bytes32 decision, bool decided, bool approved);
}

interface ICrossVM {
    function executeCrossVMCall(uint8 lane, string calldata target, bytes calldata payload)
        external
        returns (bytes memory);
}

/// One grant, bound at creation to one threshold-approved application and its intended applicant.
contract DecisionGate {
    address constant BRIDGE = address(0x0901);
    string constant RECEIPTS = "qor1xjayq5ev55tkzpml9klxwyshr7gdrha0nurha9jhm0f0gdckksgs3gltw8";
    IScore public immutable model;
    uint256 public immutable application;
    address public immutable beneficiary;
    string public target;
    bool public released;
    bool public recorded;
    event Crossed(bool payout, bytes reply);
    error BridgeUnavailable();
    error BridgeRefused(bytes reason);

    constructor(IScore model_, uint256 id, address applicant, string memory nativeTarget) {
        require(
            address(model_).code.length != 0 && applicant != address(0) && bytes(nativeTarget).length != 0,
            "grant configuration"
        );
        model = model_;
        application = id;
        beneficiary = applicant;
        target = nativeTarget;
    }
    modifier approved() {
        (address applicant,,, bool decided, bool passed) = model.applications(application);
        require(decided && passed && applicant == beneficiary, "encrypted check did not pass");
        _;
    }

    function release() external approved {
        require(!released, "already released");
        released = true;
        emit Crossed(true, callNative(target, bytes('{"release":{}}')));
    }

    /// Independent public receipt of the same check. This can run on Diana before payout governance.
    function record() external approved {
        require(!recorded, "already recorded");
        recorded = true;
        emit Crossed(false, callNative(RECEIPTS, bytes('{"record":{"note":"Fhish threshold approval"}}')));
    }

    function callNative(string memory destination, bytes memory payload) private returns (bytes memory reply) {
        // Preserve the precompile's wire response, including a raw Native reply.
        bool ok;
        (ok, reply) = BRIDGE.call(abi.encodeCall(ICrossVM.executeCrossVMCall, (1, destination, payload)));
        if (!ok) revert BridgeRefused(reply);
        if (reply.length == 0) revert BridgeUnavailable();
    }
}
