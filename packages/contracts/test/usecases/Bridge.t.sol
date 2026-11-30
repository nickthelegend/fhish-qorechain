// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Pqc} from "../utils/PqcHarness.sol";
import {BridgeEscrow} from "../../src/usecases/BridgeEscrow.sol";

contract BridgeTest is Test {
    function testDomainBoundDeliveryReplayAndPullRelease() public {
        Pqc.install();
        bytes memory key = Pqc.pk(14);
        BridgeEscrow escrow = new BridgeEscrow(98001, keccak256(key));
        escrow.bindPeer(makeAddr("remote"));
        address payee = makeAddr("payee");
        escrow.lock{value: 4e12}(payee);
        bytes memory signature = Pqc.sign(14, escrow.messageDigest(1, payee, 3));
        vm.expectRevert("bad witness");
        escrow.deliver(1, payee, 4, key, signature);
        escrow.deliver(1, payee, 3, key, signature);
        vm.expectRevert("invalid delivery");
        escrow.deliver(1, payee, 3, key, signature);
        vm.prank(payee);
        escrow.collect(payable(payee));
        assertEq(payee.balance, 3e12);
    }
}
