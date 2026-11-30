// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {euint64, externalEuint64} from "../FHE.sol";

/// Fhish confidential fungible token interface. Amounts and balances are executor handles.
/// Attested overloads import a client ciphertext. Composed overloads require ACLs for caller and token.
interface IFhishConfidentialToken {
    event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount);
    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event Approval(address indexed holder, address indexed spender, bytes32 allowance);
    event AuditorSet(address indexed auditor);
    event ViewGrant(address indexed holder, address indexed viewer, bool enabled);
    event ViewRequested(uint256 indexed requestId, address indexed subject, address indexed reader, bytes32 handle);

    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);
    function confidentialTotalSupply() external view returns (euint64);
    function confidentialBalanceOf(address holder) external view returns (euint64);
    function confidentialAllowance(address holder, address spender) external view returns (euint64);
    function approve(address spender, externalEuint64 amount, bytes calldata proof) external;
    function isOperator(address holder, address spender) external view returns (bool);
    function setOperator(address spender, uint48 until) external;

    function confidentialTransfer(address to, euint64 amount) external returns (euint64 moved);
    function confidentialTransfer(address to, externalEuint64 amount, bytes calldata proof)
        external
        returns (euint64 moved);
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 moved);
    function confidentialTransferFrom(address from, address to, externalEuint64 amount, bytes calldata proof)
        external
        returns (euint64 moved);

    function auditor() external view returns (address);
    function setAuditor(address next) external;
    function grantView(address reader, bool enabled) external;
    function requestBalanceView(address holder) external returns (uint256 requestId);
    function requestMovementAudit(bytes32 handle) external returns (uint256 requestId);
}
