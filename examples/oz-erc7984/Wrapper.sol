// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC7984ERC20Wrapper, ERC7984, IERC20} from "oz/contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract CompatWrapper is ERC7984ERC20Wrapper {
    constructor(IERC20 underlyingToken)
        ERC7984("Wrapped compatibility units", "cUNIT", "")
        ERC7984ERC20Wrapper(underlyingToken) {}
}

// A fixed supply of six-decimal units for the local wrap/unwrap scenario.
contract ExampleAsset is ERC20 {
    constructor() ERC20("Compatibility units", "UNIT") { _mint(msg.sender, 100); }
    function decimals() public pure override returns (uint8) { return 6; }
}
