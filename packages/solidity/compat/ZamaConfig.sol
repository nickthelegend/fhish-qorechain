// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CompatRuntimeAddress} from "./CompatRuntime.sol";

abstract contract ZamaEthereumConfig {
    constructor() {
        require(address(CompatRuntimeAddress).code.length != 0, "Missing Fhish compatibility runtime");
    }
}
