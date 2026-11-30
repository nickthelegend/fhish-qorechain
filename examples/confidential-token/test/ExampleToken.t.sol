// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ExampleToken} from "src/ExampleToken.sol";
import {ApplicationTest} from "@fhish/solidity/testing/ApplicationTest.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";

contract ExampleTokenTest is ApplicationTest {
    function testOperatorCanBeRevoked() public {
        ExampleToken t = new ExampleToken(ex, oracle, ExampleToken.Mode.Standalone, address(0), 1, 0, "Example", "UNIT");
        t.setOperator(address(123), type(uint48).max);
        require(t.isOperator(address(this), address(123)));
        t.setOperator(address(123), 0);
        require(!t.isOperator(address(this), address(123)));
    }
}
