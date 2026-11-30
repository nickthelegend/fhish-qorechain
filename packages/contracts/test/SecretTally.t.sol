// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishBase} from "./utils/FhishBase.sol";
import {SecretTally} from "../src/examples/SecretTally.sol";
import {externalEbool} from "../src/FHE.sol";

contract SecretTallyTest is FhishBase {
    function testBallotToClosingReceipt() public {
        uint256 end = block.number + 5;
        SecretTally poll = new SecretTally(executor, oracle, end);
        (bytes32 h, bytes memory proof) = _input(address(poll), alice, keccak256("ballot"), 0);
        vm.startPrank(alice);
        poll.vote(externalEbool.wrap(h), proof);
        vm.expectRevert("voting closed or already voted");
        poll.vote(externalEbool.wrap(h), proof);
        vm.stopPrank();

        vm.expectRevert("poll open or already requested");
        poll.close();
        vm.roll(end);
        uint256 id = poll.close();
        vm.expectRevert("poll open or already requested");
        poll.close();
        (bytes32 handle,,,,) = oracle.requests(id);
        assertTrue(executor.publicDecryptable(handle));
        assertFalse(executor.isAllowed(handle, alice));
        assertFalse(poll.settled());

        (uint256 batch, uint256 from, uint256 to) = _postBatch();
        uint256 i = _indexOf(handle);
        bytes32 digest = ops[i].digest;
        (uint8[] memory idx, bytes[] memory pks, bytes[] memory sigs) =
            _quorum(oracle.decryptionDigest(id, handle, digest, 1), 0, 2);
        vm.roll(block.number + WINDOW);
        oracle.fulfill(id, 1, digest, uint64(batch), _proof(i, from, to), idx, pks, sigs);
        assertTrue(poll.settled());
        assertEq(poll.yesVotes(), 1);
    }
}
