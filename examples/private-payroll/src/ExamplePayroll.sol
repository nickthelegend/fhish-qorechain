// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

contract ExamplePayroll is TokenApp {
    mapping(address => mapping(bytes32 => bool)) public processed;
    event Payslip(address indexed employer, address indexed employee, bytes32 indexed run, bytes32 paid);

    constructor(FhishToken payment) TokenApp(payment) {}

    function pay(bytes32 run, address[] calldata employees, Input[] calldata salaries) external {
        require(
            !processed[msg.sender][run] && employees.length > 0 && employees.length == salaries.length,
            "invalid pay run"
        );
        processed[msg.sender][run] = true;
        for (uint256 i; i < employees.length; ++i) {
            euint64 paid = _pull(token, msg.sender, employees[i], _input(salaries[i]));
            emit Payslip(msg.sender, employees[i], run, FHE.toBytes32(paid));
        }
    }
}
