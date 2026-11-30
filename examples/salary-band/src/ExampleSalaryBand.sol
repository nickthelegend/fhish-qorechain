// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, externalEuint64} from "@fhish/solidity/FHE.sol";
import {FhishExecutor} from "@fhish/solidity/FhishExecutor.sol";
import {FhishDecryptionOracle} from "@fhish/solidity/FhishDecryptionOracle.sol";
import {EncryptedScore} from "@fhish/solidity/examples/EncryptedScore.sol";

contract ExampleSalaryBand is EncryptedScore {
    uint64 public immutable lower;
    uint64 public immutable upper;

    constructor(
        FhishExecutor ex,
        FhishDecryptionOracle or_,
        address reviewer,
        uint64[] memory w,
        uint64 b,
        uint64 cutoff,
        uint64 low,
        uint64 high
    ) EncryptedScore(ex, or_, reviewer, w, b, cutoff) {
        require(low <= high, "invalid band");
        lower = low;
        upper = high;
    }

    function checkBand(externalEuint64 input, bytes calldata proof) external returns (uint256 id) {
        euint64 salary = FHE.fromExternal(input, proof);
        euint64 aboveFloor = FHE.select(FHE.le(FHE.asEuint64(lower), salary), FHE.asEuint64(1), FHE.asEuint64(0));
        euint64 decision = FHE.select(FHE.le(salary, FHE.asEuint64(upper)), aboveFloor, FHE.asEuint64(0));
        FHE.makePubliclyDecryptable(decision);
        id = oracle.requestDecryption(FHE.toBytes32(decision), this.onDecision.selector);
        FHE.allow(salary, msg.sender);
        applications[id] = Application(msg.sender, FHE.toBytes32(salary), FHE.toBytes32(decision), false, false);
        latest[msg.sender] = id;
        emit Applied(msg.sender, id, FHE.toBytes32(salary));
    }
}
