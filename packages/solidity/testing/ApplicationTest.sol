// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {FhishExecutor} from "../FhishExecutor.sol";
import {FhishCommittee} from "../FhishCommittee.sol";
import {FhishSettlement} from "../FhishSettlement.sol";
import {FhishDecryptionOracle} from "../FhishDecryptionOracle.sol";
import {SealKeyRegistry} from "../SealKeyRegistry.sol";
import {FhishToken} from "../usecases/FhishToken.sol";

interface TestVm {
    function deployCode(string calldata artifact, bytes calldata args) external returns (address);
    function expectRevert(bytes calldata reason) external;
    function prank(address sender) external;
    function roll(uint256 height) external;
}

/// Deploy real contracts for local application state and permission tests.
/// Signature, ciphertext evaluation and quorum paths run against the network services.
abstract contract ApplicationTest {
    TestVm internal constant vm = TestVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    FhishExecutor internal ex;
    FhishDecryptionOracle internal oracle;

    function setUp() public {
        ex = new FhishExecutor(bytes32(0));
        bytes32[] memory hashes = new bytes32[](3);
        FhishCommittee committee = new FhishCommittee(hashes, 2);
        FhishSettlement settlement = new FhishSettlement(ex, committee, address(this), 5, 1);
        oracle = new FhishDecryptionOracle(ex, settlement, committee, new SealKeyRegistry(true));
    }

    function asset() internal returns (FhishToken) {
        return new FhishToken(ex, oracle, FhishToken.Mode.Standalone, address(0), 1, 0, "Test units", "UNIT");
    }
}
