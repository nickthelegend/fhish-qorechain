// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {FHE, euint64, externalEuint64} from "@fhish/solidity/FHE.sol";
import {FhishConfig} from "@fhish/solidity/FhishConfig.sol";

contract Double {
    mapping(address => euint64) public result;
    constructor() { FhishConfig.configure(FhishConfig.current()); }

    function compute(externalEuint64 input, bytes calldata proof) external {
        result[msg.sender] = FHE.allow(FHE.mul(FHE.fromExternal(input, proof), 2), msg.sender);
    }
}
