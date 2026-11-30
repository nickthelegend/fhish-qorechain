// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

/// One lender supplies liquidity and publishes a bounded collateral requirement per debt unit.
/// Health factor is the exact encrypted fraction collateral / requiredCollateral (healthy at >= 1).
contract ExampleLending is TokenApp {
    FhishToken public immutable loan;
    address public immutable lender;
    uint16 public requirement;

    struct Position {
        euint64 collateral;
        euint64 debt;
    }
    mapping(address => Position) public positions;
    event Health(address indexed borrower, bytes32 collateral, bytes32 requiredCollateral);
    event RequirementSet(uint16 collateralPerDebt);

    constructor(FhishToken collateral, FhishToken loan_, uint16 ratio) TokenApp(collateral) {
        _pair(loan_);
        loan = loan_;
        lender = msg.sender;
        setRequirement(ratio);
    }

    function setRequirement(uint16 ratio) public {
        require(msg.sender == lender && ratio != 0, "lender or ratio");
        requirement = ratio;
        emit RequirementSet(ratio);
    }

    function _position(address borrower) private returns (Position storage p) {
        p = positions[borrower];
        if (!FHE.isInitialized(p.debt)) {
            p.debt = _zero();
            p.collateral = _zero();
        }
    }

    function deposit(Input calldata amount) external {
        Position storage p = _position(msg.sender);
        euint64 paid = _pull(token, msg.sender, address(this), _input(amount));
        p.collateral = FHE.allow(FHE.add(p.collateral, paid), msg.sender);
    }

    function borrow(Input calldata amount) external {
        Position storage p = _position(msg.sender);
        euint64 want = _input(amount);
        // Bound the entire debt before multiplying, including future price updates.
        euint64 room = FHE.sub(FHE.asEuint64(type(uint64).max / type(uint16).max), p.debt);
        want = FHE.select(FHE.le(want, room), want, _zero());
        euint64 required = FHE.mul(FHE.add(p.debt, want), requirement);
        euint64 paid = _send(loan, msg.sender, FHE.select(FHE.le(required, p.collateral), want, _zero()));
        p.debt = FHE.allow(FHE.add(p.debt, paid), msg.sender);
    }

    function repay(Input calldata amount) external {
        Position storage p = _position(msg.sender);
        euint64 want = _input(amount);
        euint64 paid = _pull(loan, msg.sender, address(this), FHE.select(FHE.le(want, p.debt), want, p.debt));
        p.debt = FHE.allow(FHE.sub(p.debt, paid), msg.sender);
    }

    function withdraw(Input calldata amount) external {
        Position storage p = _position(msg.sender);
        euint64 want = _input(amount);
        want = FHE.select(FHE.le(want, p.collateral), want, _zero());
        euint64 left = FHE.sub(p.collateral, want);
        euint64 paid = _send(token, msg.sender, FHE.select(FHE.le(FHE.mul(p.debt, requirement), left), want, _zero()));
        p.collateral = FHE.allow(FHE.sub(p.collateral, paid), msg.sender);
    }

    function health() external returns (euint64 collateral, euint64 requiredCollateral) {
        Position storage p = _position(msg.sender);
        collateral = FHE.allow(p.collateral, msg.sender);
        requiredCollateral = FHE.allow(FHE.mul(p.debt, requirement), msg.sender);
        emit Health(msg.sender, FHE.toBytes32(collateral), FHE.toBytes32(requiredCollateral));
    }

    function liquidate(address borrower) external {
        Position storage p = _position(borrower);
        euint64 zero = _zero();
        euint64 required = FHE.mul(p.debt, requirement);
        ebool healthy = FHE.le(required, p.collateral);
        euint64 seized = FHE.select(healthy, zero, p.collateral);
        p.debt = FHE.allow(FHE.select(healthy, p.debt, zero), borrower);
        p.collateral = FHE.allow(FHE.sub(p.collateral, seized), borrower);
        _send(token, lender, seized);
    }

    function redeemLiquidity(Input calldata amount) external {
        require(msg.sender == lender, "lender only");
        _send(loan, lender, _input(amount));
    }
}
