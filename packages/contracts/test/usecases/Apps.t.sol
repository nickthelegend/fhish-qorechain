// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {UseCaseBase} from "./UseCaseBase.sol";
import {FhishToken} from "../../src/usecases/FhishToken.sol";
import {TokenApp} from "../../src/usecases/TokenApp.sol";
import {PrivatePayroll} from "../../src/usecases/PrivatePayroll.sol";
import {PrivateAirdrop} from "../../src/usecases/PrivateAirdrop.sol";
import {MultiLimitMandate} from "../../src/usecases/MultiLimitMandate.sol";
import {ConfidentialOTC} from "../../src/usecases/ConfidentialOTC.sol";
import {PrivateLending} from "../../src/usecases/PrivateLending.sol";
import {SealedAuction} from "../../src/usecases/SealedAuction.sol";
import {SalaryBandScore} from "../../src/usecases/SalaryBandScore.sol";
import {FHE, euint64} from "../../src/FHE.sol";

contract PaymentsTest is UseCaseBase {
    function testPayRunAndFundedClaimCannotReplay() public {
        PrivatePayroll p = new PrivatePayroll(cash);
        PrivateAirdrop d = new PrivateAirdrop(cash);
        cash.setOperator(address(p), type(uint48).max);
        cash.setOperator(address(d), type(uint48).max);
        address[] memory recipients = new address[](1);
        recipients[0] = address(this);
        TokenApp.Input[] memory salaries = new TokenApp.Input[](1);
        salaries[0] = input(address(p), address(this), "salary");
        p.pay("week", recipients, salaries);
        vm.expectRevert("invalid pay run");
        p.pay("week", recipients, salaries);
        d.allocate(address(this), input(address(d), address(this), "claim"));
        vm.prank(bob);
        vm.expectRevert("no claim");
        d.claim();
        d.claim();
        vm.expectRevert("no claim");
        d.claim();
    }

    function testMandateHidesAllLimitsFromAgent() public {
        MultiLimitMandate m = new MultiLimitMandate(cash, bob);
        m.configure(input(address(m), address(this), "total"), input(address(m), address(this), "per payment"));
        m.setPayee(address(this), input(address(m), address(this), "payee"));
        TokenApp.Input memory pay = input(address(m), bob, "pay");
        vm.prank(bob);
        m.pay(address(this), pay);
        assertFalse(executor.isAllowed(FHE.toBytes32(m.remaining()), bob));
        assertFalse(executor.isAllowed(FHE.toBytes32(m.perPayment()), bob));
        assertFalse(executor.isAllowed(FHE.toBytes32(m.payeeRemaining(address(this))), bob));
    }

    function testSalaryOnlyApplicantCanOpen() public {
        uint64[] memory weights = new uint64[](1);
        weights[0] = 1;
        SalaryBandScore score = new SalaryBandScore(executor, oracle, bob, weights, 0, 1, 5, 10);
        TokenApp.Input memory salary = input(address(score), alice, "salary");
        vm.prank(alice);
        uint256 id = score.checkBand(salary.handle, salary.proof);
        (, bytes32 h, bytes32 bit,,) = score.applications(id);
        assertTrue(executor.publicDecryptable(bit));
        assertFalse(executor.publicDecryptable(h));
        assertFalse(executor.isAllowed(h, bob));
    }
}

contract MarketsTest is UseCaseBase {
    FhishToken goods;

    function setUp() public override {
        super.setUp();
        goods = new FhishToken(executor, oracle, FhishToken.Mode.Standalone, address(0), 1, 0, "Lot", "L");
    }

    function testAuctionClosesOnlyOnceAndBidsStayPrivate() public {
        SealedAuction a = new SealedAuction(cash, goods, 20, block.number + 5);
        goods.setOperator(address(a), type(uint48).max);
        a.list(input(address(a), address(this), "lot"));
        register(bob);
        vm.prank(bob);
        cash.setOperator(address(a), type(uint48).max);
        TokenApp.Input memory bid = input(address(a), bob, "bid");
        vm.prank(bob);
        a.bid(bid);
        vm.prank(bob);
        vm.expectRevert("cannot bid");
        a.bid(bid);
        assertEq(oracle.requestCount(), 0);
        vm.roll(block.number + 5);
        uint256 id = a.close();
        (bytes32 handle,,,,) = oracle.requests(id);
        assertTrue(executor.publicDecryptable(handle));
        vm.expectRevert("cannot close");
        a.close();
        vm.expectRevert("no settled bid");
        a.settleBid(bob);
    }

    function testTakerAndLenderAuthorization() public {
        ConfidentialOTC market = new ConfidentialOTC(cash, goods);
        cash.setOperator(address(market), type(uint48).max);
        uint256 id = market.offer(
            bob, input(address(market), address(this), "sell"), input(address(market), address(this), "ask")
        );
        vm.expectRevert("named taker only");
        market.fill(id);
        market.cancel(id);
        vm.prank(bob);
        vm.expectRevert("named taker only");
        market.fill(id);
        PrivateLending l = new PrivateLending(goods, cash, 2);
        vm.prank(alice);
        vm.expectRevert("lender or ratio");
        l.setRequirement(9);
        goods.setOperator(address(l), type(uint48).max);
        l.deposit(input(address(l), address(this), "collateral"));
        l.borrow(input(address(l), address(this), "loan"));
        (euint64 collateral, euint64 debt) = l.positions(address(this));
        assertFalse(executor.publicDecryptable(FHE.toBytes32(collateral)));
        assertFalse(executor.isAllowed(FHE.toBytes32(debt), alice));
    }
}
