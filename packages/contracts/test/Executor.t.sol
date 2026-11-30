// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FhishBase} from "./utils/FhishBase.sol";
import {Pqc} from "./utils/PqcHarness.sol";
import {FhishExecutor} from "../src/FhishExecutor.sol";
import {FHE, euint64, ebool, externalEuint64} from "../src/FHE.sol";
import {FhishApp} from "../src/FhishApp.sol";
import {FhishDecryptionOracle} from "../src/FhishDecryptionOracle.sol";

/// A minimal app exercising the FHE library (add/sub/le/select/max/eq, inputs, ACL).
contract Calc is FhishApp {
    euint64 public last;
    ebool public lastBool;

    constructor(FhishExecutor e, FhishDecryptionOracle o) FhishApp(e, o) {}

    function run(uint64 x, uint64 y) external returns (bytes32 sum, bytes32 diff, bytes32 lo, bytes32 hi, bytes32 same) {
        euint64 a = FHE.asEuint64(x);
        euint64 b = FHE.asEuint64(y);
        sum = FHE.toBytes32(FHE.add(a, b));
        diff = FHE.toBytes32(FHE.sub(a, b));
        ebool aLeB = FHE.le(a, b);
        lo = FHE.toBytes32(FHE.select(aLeB, a, b));
        hi = FHE.toBytes32(FHE.max(a, b));
        same = FHE.toBytes32(FHE.eq(a, a));
    }

    function useInput(externalEuint64 h, bytes calldata proof) external returns (bytes32) {
        last = FHE.add(FHE.fromExternal(h, proof), FHE.asEuint64(1));
        return FHE.toBytes32(last);
    }

    function share(address to) external {
        FHE.allow(last, to);
    }

    function tryUse(bytes32 h) external returns (bytes32) {
        return FHE.toBytes32(FHE.add(euint64.wrap(h), FHE.asEuint64(1)));
    }
}

contract ExecutorTest is FhishBase {
    Calc calc;
    Calc other;

    function setUp() public override {
        super.setUp();
        calc = new Calc(executor, oracle);
        other = new Calc(executor, oracle);
    }

    function test_opsGetTypedHandlesAndExtendTheHashChain() public {
        (bytes32 sum,, bytes32 lo, bytes32 hi, bytes32 same) = calc.run(7, 5);
        assertEq(executor.typeOf(sum), 5);
        assertEq(executor.typeOf(lo), 5);
        assertEq(executor.typeOf(hi), 5);
        assertEq(executor.typeOf(same), 0); // ebool
        assertEq(uint8(uint256(sum)), 1); // version byte
        assertEq(executor.seq(), 8); // 2 trivial + add, sub, le, select, max, eq
        // the chain: acc_s = keccak(acc_{s-1}, s, op, a, b, c, result)
        _collect();
        bytes32 acc;
        for (uint256 i = 0; i < ops.length; i++) {
            assertEq(executor.producedBy(ops[i].result), ops[i].seq);
            acc = executor.accAt(ops[i].seq);
            assertTrue(acc != bytes32(0));
        }
        assertEq(acc, executor.accAt(executor.seq()));
    }

    function test_aclStopsAContractFromUsingAnotherContractsHandle() public {
        (bytes32 sum,,,,) = calc.run(1, 2);
        vm.expectRevert(abi.encodeWithSelector(FhishExecutor.NotAllowed.selector, sum, address(other)));
        other.tryUse(sum);
    }

    function test_inputWithAValidCoprocessorAttestationIsAccepted() public {
        (bytes32 h, bytes memory proof) = _input(address(calc), alice, keccak256("alice's ciphertext"), 5);
        vm.prank(alice);
        bytes32 r = calc.useInput(externalEuint64.wrap(h), proof);
        assertEq(executor.typeOf(r), 5);
        // the input op itself is recorded with the ciphertext digest as its first operand
        _collect();
        assertEq(ops.length, 3); // input, trivial(1), add
    }

    function test_inputBoundToAnotherUserOrAppIsRejected() public {
        (bytes32 h, bytes memory proof) = _input(address(calc), alice, keccak256("ct"), 5);
        vm.prank(bob); // bob replays alice's attested input
        vm.expectRevert(FhishExecutor.BadInputHandle.selector);
        calc.useInput(externalEuint64.wrap(h), proof);
        vm.prank(alice); // alice uses it through a different app
        vm.expectRevert(FhishExecutor.BadInputHandle.selector);
        other.useInput(externalEuint64.wrap(h), proof);
    }

    function test_inputSignedByAnotherKeyOrOverAnotherDigestIsRejected() public {
        bytes32 ct = keccak256("ct");
        bytes32 h = executor.inputHandleOf(ct, alice, address(calc), 5);
        bytes32 d = executor.inputAttestationDigest(h, ct, alice, address(calc));
        bytes memory wrongKey = abi.encode(ct, Pqc.pk(999), Pqc.sign(999, d));
        vm.prank(alice);
        vm.expectRevert(FhishExecutor.BadCoprocessorKey.selector);
        calc.useInput(externalEuint64.wrap(h), wrongKey);
        bytes memory wrongDigest = abi.encode(ct, coprocessorPk, Pqc.sign(COPROCESSOR_SEED, keccak256("other")));
        vm.prank(alice);
        vm.expectRevert(FhishExecutor.BadInputSignature.selector);
        calc.useInput(externalEuint64.wrap(h), wrongDigest);
    }

    function test_allowAndPublicDecryptionNeedAccess() public {
        (bytes32 h, bytes memory proof) = _input(address(calc), alice, keccak256("ct"), 5);
        vm.prank(alice);
        bytes32 r = calc.useInput(externalEuint64.wrap(h), proof);
        assertFalse(executor.isAllowed(r, bob));
        calc.share(bob);
        assertTrue(executor.isAllowed(r, bob));
        vm.expectRevert(abi.encodeWithSelector(FhishExecutor.NotAllowed.selector, r, address(this)));
        executor.makePubliclyDecryptable(r);
    }

    function test_trivialBoolIsNormalisedAndUnknownTypesRejected() public {
        bytes32 t = executor.trivialEncrypt(42, 0);
        assertEq(executor.typeOf(t), 0);
        vm.expectRevert(abi.encodeWithSelector(FhishExecutor.WrongType.selector, bytes32(0), uint8(3)));
        executor.trivialEncrypt(1, 3);
    }

    function test_opsCheckOperandTypes() public {
        bytes32 b = executor.trivialEncrypt(1, 0);
        bytes32 u = executor.trivialEncrypt(1, 5);
        vm.expectRevert(abi.encodeWithSelector(FhishExecutor.WrongType.selector, b, uint8(5)));
        executor.add(b, u);
        vm.expectRevert(abi.encodeWithSelector(FhishExecutor.UnknownHandle.selector, bytes32(uint256(0x0501))));
        executor.add(bytes32(uint256(0x0501)), u);
    }
}
