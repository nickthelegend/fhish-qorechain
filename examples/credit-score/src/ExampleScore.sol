// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool, externalEuint64} from "@fhish/solidity/FHE.sol";
import {FhishApp} from "@fhish/solidity/FhishApp.sol";
import {FhishExecutor} from "@fhish/solidity/FhishExecutor.sol";
import {FhishDecryptionOracle} from "@fhish/solidity/FhishDecryptionOracle.sol";

/// Score: a lender's quantized linear model, run on features nobody but the applicant can read.
///
/// score = bias + sum_i weights[i] * x_i, with every x_i an encrypted input and the model public. The lender learns
/// only the decision `score >= threshold`, threshold-decrypted by the committee (2 of 3, ML-DSA-87, settlement-proven);
/// the applicant alone may decrypt the score itself.
contract ExampleScore is FhishApp {
    struct Application {
        address applicant;
        bytes32 score;
        bytes32 approved;
        bool decided;
        bool approvedResult;
    }

    address public immutable lender;
    uint64[] public weights;
    uint64 public immutable bias;
    uint64 public immutable threshold;
    mapping(uint256 => Application) public applications; // by oracle request id
    mapping(address => uint256) public latest;

    event Applied(address indexed applicant, uint256 indexed requestId, bytes32 score);
    event Decided(address indexed applicant, uint256 indexed requestId, bool approved);

    error WrongFeatureCount(uint256 got, uint256 want);

    constructor(
        FhishExecutor executor_,
        FhishDecryptionOracle oracle_,
        address lender_,
        uint64[] memory weights_,
        uint64 bias_,
        uint64 threshold_
    ) FhishApp(executor_, oracle_) {
        lender = lender_;
        weights = weights_;
        bias = bias_;
        threshold = threshold_;
    }

    function featureCount() external view returns (uint256) {
        return weights.length;
    }

    function submit(externalEuint64[] calldata features, bytes[] calldata proofs) external returns (uint256 requestId) {
        if (features.length != weights.length || proofs.length != weights.length) {
            revert WrongFeatureCount(features.length, weights.length);
        }
        euint64 score = FHE.asEuint64(bias);
        for (uint256 i = 0; i < weights.length; i++) {
            score = FHE.add(score, FHE.mul(FHE.fromExternal(features[i], proofs[i]), weights[i]));
        }
        ebool approved = FHE.le(FHE.asEuint64(threshold), score);
        FHE.allowThis(score);
        FHE.allow(score, msg.sender); // only the applicant reads the score
        FHE.makePubliclyDecryptable(approved); // everyone may learn the decision, nothing else
        requestId = oracle.requestDecryption(FHE.toBytes32(approved), this.onDecision.selector);
        applications[requestId] = Application(msg.sender, FHE.toBytes32(score), FHE.toBytes32(approved), false, false);
        latest[msg.sender] = requestId;
        emit Applied(msg.sender, requestId, FHE.toBytes32(score));
    }

    function onDecision(uint256 requestId, uint64 plaintext) external onlyOracle {
        Application storage a = applications[requestId];
        a.decided = true;
        a.approvedResult = plaintext == 1;
        emit Decided(a.applicant, requestId, a.approvedResult);
    }
}
