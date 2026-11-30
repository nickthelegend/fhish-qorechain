// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, externalEbool} from "@fhish/solidity/FHE.sol";
import {FhishApp} from "@fhish/solidity/FhishApp.sol";
import {FhishExecutor} from "@fhish/solidity/FhishExecutor.sol";
import {FhishDecryptionOracle} from "@fhish/solidity/FhishDecryptionOracle.sol";

/// Tutorial poll with one ballot per address and a single public closing total.
contract ExampleVoting is FhishApp {
    uint256 public immutable closesAt;
    mapping(address => bool) public voted;
    euint64 private yes;
    bool public requested;
    bool public settled;
    uint64 public yesVotes;

    constructor(FhishExecutor ex, FhishDecryptionOracle or_, uint256 endBlock) FhishApp(ex, or_) {
        require(endBlock > block.number, "deadline passed");
        closesAt = endBlock;
        yes = FHE.asEuint64(0);
    }

    function vote(externalEbool ballot, bytes calldata proof) external {
        require(block.number < closesAt && !voted[msg.sender], "voting closed or already voted");
        voted[msg.sender] = true;
        euint64 increment = FHE.select(FHE.fromExternal(ballot, proof), FHE.asEuint64(1), FHE.asEuint64(0));
        yes = FHE.add(yes, increment);
    }

    function close() external returns (uint256 requestId) {
        require(block.number >= closesAt && !requested, "poll open or already requested");
        requested = true;
        FHE.makePubliclyDecryptable(yes);
        return oracle.requestDecryption(FHE.toBytes32(yes), this.onTotal.selector);
    }

    function onTotal(uint256, uint64 value) external onlyOracle {
        yesVotes = value;
        settled = true;
    }
}
