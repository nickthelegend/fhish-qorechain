// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {PQC} from "../../src/lib/PQC.sol";
import {Merkle, PqcVerifyFfi} from "../utils/PqcHarness.sol";
import {FhishExecutor} from "../../src/FhishExecutor.sol";
import {FhishDecryptionOracle} from "../../src/FhishDecryptionOracle.sol";
import {FhishCommittee} from "../../src/FhishCommittee.sol";
import {FhishSettlement} from "../../src/FhishSettlement.sol";
import {SealKeyRegistry} from "../../src/SealKeyRegistry.sol";
import {ConfidentialQOR} from "../../src/examples/ConfidentialQOR.sol";
import {externalEuint64} from "../../src/FHE.sol";

contract AccountingHandler is Test {
    struct Record {
        uint8 op;
        bytes32 result;
        bytes32[3] args;
        bytes32[3] prior;
    }

    uint64 constant WINDOW = 5;
    uint256 constant BOND = 2 ether;
    address[2] internal holders = [address(0x1001), address(0x1002)];
    address constant OUTSIDER = address(0x1003);
    FhishExecutor public ex;
    FhishSettlement public st;
    FhishDecryptionOracle public oracle;
    ConfidentialQOR public token;
    bytes[4] internal keys;
    mapping(bytes32 => bytes32) internal digests;
    uint64[2] internal balances;
    uint256 public completed;
    uint256 public batches;
    uint256 public deposits;
    uint256 public payouts;

    constructor() {
        vm.etch(address(0xa01), address(new PqcVerifyFfi()).code);
        keys = abi.decode(_ffi("keys", ""), (bytes[4]));
        bytes32[] memory hashes = new bytes32[](3);
        for (uint256 i; i < 3; ++i) {
            hashes[i] = keccak256(keys[i + 1]);
        }
        ex = new FhishExecutor(keccak256(keys[0]));
        FhishCommittee committee = new FhishCommittee(hashes, 2);
        st = new FhishSettlement(ex, committee, address(this), WINDOW, 0.5 ether);
        oracle = new FhishDecryptionOracle(ex, st, committee, new SealKeyRegistry(false));
        token = new ConfidentialQOR(ex, oracle);
        vm.deal(address(this), BOND);
        st.postBond{value: BOND}();
        for (uint8 i; i < 2; ++i) {
            vm.deal(holders[i], 1 ether);
            wrap(i, 99);
        }
    }

    function _ffi(string memory endpoint, bytes memory data) internal returns (bytes memory) {
        string[] memory cmd = new string[](8);
        cmd[0] = "curl";
        cmd[1] = "--fail";
        cmd[2] = "--silent";
        cmd[3] = "--unix-socket";
        cmd[4] = vm.envString("FHISH_FFI_SOCKET");
        cmd[5] = "--data-binary";
        cmd[6] = vm.toString(data);
        cmd[7] = string.concat("http://localhost/", endpoint);
        return vm.ffi(cmd);
    }

    function _sig(uint8 i, bytes32 digest) internal returns (bytes memory) {
        return abi.decode(_ffi("sign", abi.encode(i, digest)), (bytes));
    }

    function _open(bytes32 handle) internal returns (uint64) {
        return abi.decode(_ffi("open", abi.encode(digests[handle])), (uint64));
    }

    function _recordedBatch() internal returns (bytes32[] memory leaves) {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint64 from = st.nextSeq();
        uint64 to = ex.seq();
        uint256 n = to - from + 1;
        Record[] memory records = new Record[](n);
        bytes32[] memory results = new bytes32[](n);
        uint256 j;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != address(ex) || logs[i].topics[0] != FhishExecutor.FheOp.selector) continue;
            assertEq(uint256(logs[i].topics[1]), from + j);
            (uint8 op, bytes32 a, bytes32 b, bytes32 c,) =
                abi.decode(logs[i].data, (uint8, bytes32, bytes32, bytes32, bytes32));
            results[j] = logs[i].topics[2];
            records[j] = Record(op, results[j], [a, b, c], [digests[a], digests[b], digests[c]]);
            ++j;
        }
        assertEq(j, n);
        bytes32[] memory ct = abi.decode(_ffi("evaluate", abi.encode(records)), (bytes32[]));
        assertEq(ct.length, n);
        leaves = new bytes32[](n);
        for (uint256 i; i < n; ++i) {
            digests[results[i]] = ct[i];
            leaves[i] = st.leaf(from + uint64(i), results[i], ct[i]);
        }
        bytes32 message = st.batchDigest(batches, from, to, ex.accAt(to), Merkle.root(leaves));
        bytes memory signature = _sig(0, message);
        if (batches == 0) {
            bytes memory otherSignature = _sig(1, message);
            vm.expectRevert(FhishSettlement.BadBatchSignature.selector);
            st.postBatch(to, results, ct, keys[0], otherSignature);
            (results[0], results[1]) = (results[1], results[0]);
            vm.expectRevert(abi.encodeWithSelector(FhishSettlement.NotProducedAt.selector, results[0], from));
            st.postBatch(to, results, ct, keys[0], signature);
            (results[0], results[1]) = (results[1], results[0]);
        }
        uint256 id = st.postBatch(to, results, ct, keys[0], signature);
        if (id == 0) {
            vm.expectRevert(abi.encodeWithSelector(FhishSettlement.EmptyOrUnknownRange.selector, to + 1, to));
            st.postBatch(to, results, ct, keys[0], signature);
        }
        assertEq(id, batches++);
        uint256 finalAt = block.number + WINDOW;
        vm.roll(finalAt - 1);
        assertFalse(st.isFinal(id));
        vm.roll(finalAt);
        assertTrue(st.isFinal(id));
        bytes32[] memory firstProof = Merkle.proof(leaves, 0);
        assertTrue(st.verifyResult(id, from, results[0], ct[0], firstProof));
        if (n > 1) assertFalse(st.verifyResult(id, from, results[1], ct[1], firstProof));
        assertEq(st.nextSeq(), to + 1);
    }

    function wrap(uint8 side, uint16 raw) public {
        uint8 i = side % 2;
        uint64 units = uint64(raw % 250) + 1;
        uint256 amount = units * token.UNIT();
        vm.deal(holders[i], holders[i].balance + amount);
        vm.recordLogs();
        vm.prank(holders[i]);
        token.wrap{value: amount}();
        balances[i] += units;
        deposits += amount;
        _recordedBatch();
    }

    function transfer(uint8 side, uint64 units) public {
        uint8 i = side % 2;
        uint8 sample = (side / 2) % 4;
        if (sample == 0) units %= balances[i] + 1;
        if (sample == 1) units = balances[i];
        if (sample == 2) units = balances[i] + 1;
        address owner = holders[i];
        bytes32 ct = abi.decode(_ffi("input", abi.encode(units)), (bytes32));
        bytes32 handle = ex.inputHandleOf(ct, owner, address(token), 5);
        bytes memory proof =
            abi.encode(ct, keys[0], _sig(0, ex.inputAttestationDigest(handle, ct, owner, address(token))));
        vm.recordLogs();
        vm.prank(owner);
        token.confidentialTransfer(holders[1 - i], externalEuint64.wrap(handle), proof);
        if (units <= balances[i]) {
            balances[i] -= units;
            balances[1 - i] += units;
        }
        _recordedBatch();
    }

    function unwrap(uint8 side, uint16 raw) public {
        uint8 i = side % 2;
        uint64 units = uint64(raw % 300) + 1;
        uint64 expected = units <= balances[i] ? units : 0;
        uint64 from = st.nextSeq();
        uint256 before = holders[i].balance;
        vm.recordLogs();
        vm.prank(holders[i]);
        uint256 id = token.unwrap(units);
        (bytes32 h, address requester,,, bool done) = oracle.requests(id);
        assertEq(requester, address(token));
        assertFalse(done);
        assertEq(holders[i].balance, before);
        bytes32[] memory leaves = _recordedBatch();
        uint64 decrypted = _open(h);
        assertEq(decrypted, expected);
        bytes32 message = oracle.decryptionDigest(id, h, digests[h], decrypted);
        uint8[] memory idx = new uint8[](2);
        bytes[] memory pks = new bytes[](2);
        bytes[] memory sigs = new bytes[](2);
        for (uint8 n; n < 2; ++n) {
            idx[n] = n;
            pks[n] = keys[n + 1];
            sigs[n] = _sig(n + 1, message);
        }
        bytes32[] memory proof = Merkle.proof(leaves, ex.producedBy(h) - from);
        uint64 batchId = uint64(batches - 1);
        oracle.fulfill(id, decrypted, digests[h], batchId, proof, idx, pks, sigs);
        vm.expectRevert(abi.encodeWithSelector(FhishDecryptionOracle.AlreadyDone.selector, id));
        oracle.fulfill(id, decrypted, digests[h], batchId, proof, idx, pks, sigs);
        (,,,, done) = oracle.requests(id);
        assertTrue(done);
        (bytes32 receiptHandle, uint64 paid,,,, uint256 signers,,) = oracle.receipts(id);
        assertEq(receiptHandle, h);
        assertEq(paid, expected);
        assertEq(signers, 3);
        assertEq(holders[i].balance - before, expected * token.UNIT());
        balances[i] -= expected;
        payouts += expected * token.UNIT();
        ++completed;
    }

    function checkSignatureDomains(uint64 units) public {
        address owner = holders[0];
        address app = address(token);
        bytes32 ct = abi.decode(_ffi("input", abi.encode(units)), (bytes32));
        bytes32 handle = ex.inputHandleOf(ct, owner, app, 5);
        bytes32 msgHash = ex.inputAttestationDigest(handle, ct, owner, app);
        bytes memory sig = _sig(0, msgHash);
        bytes memory proof = abi.encode(ct, keys[0], sig);
        assertTrue(PQC.verifyDigest(keys[0], sig, msgHash));
        assertFalse(PQC.verifyDigest(keys[0], sig, ex.inputAttestationDigest(handle, ct, holders[1], app)));
        assertFalse(PQC.verifyDigest(keys[1], sig, msgHash));
        vm.expectRevert(FhishExecutor.BadInputHandle.selector);
        vm.prank(app);
        ex.verifyInput(handle, holders[1], proof);
        uint256 chain = block.chainid;
        vm.chainId(chain + 1);
        assertNotEq(handle, ex.inputHandleOf(ct, owner, app, 5));
        assertFalse(PQC.verifyDigest(keys[0], sig, ex.inputAttestationDigest(handle, ct, owner, app)));
        vm.expectRevert(FhishExecutor.BadInputHandle.selector);
        vm.prank(app);
        ex.verifyInput(handle, owner, proof);
        vm.chainId(chain);

        bytes32 root = st.leaf(ex.seq(), token.balanceOf(owner), digests[token.balanceOf(owner)]);
        bytes32 batch = st.batchDigest(batches, ex.seq(), ex.seq(), ex.accAt(ex.seq()), root);
        assertFalse(PQC.verifyDigest(keys[0], _sig(1, batch), batch));
    }

    function checkAccounting() public {
        uint256 supply;
        for (uint256 i; i < 2; ++i) {
            bytes32 h = token.balanceOf(holders[i]);
            assertTrue(ex.isAllowed(h, holders[i]));
            assertFalse(ex.isAllowed(h, holders[1 - i]));
            assertFalse(ex.isAllowed(h, OUTSIDER));
            assertFalse(ex.publicDecryptable(h));
            uint64 opened = _open(h);
            assertEq(opened, balances[i]);
            supply += opened;
        }
        assertEq(supply * token.UNIT(), deposits - payouts);
        assertEq(address(token).balance, deposits - payouts);
        assertEq(token.wrappedWei(), address(token).balance);
        assertEq(address(st).balance, BOND);
        assertEq(st.coprocessorBond(), BOND);
        assertEq(oracle.requestCount(), completed);
        assertEq(st.batchCount(), batches);
    }
}

contract AccountingTest is Test {
    AccountingHandler internal h;

    function setUp() public {
        vm.skip(
            !vm.envExists("FHISH_FFI_SOCKET"), "run scripts/load/production.sh foundry for real TFHE and ML-DSA FFI"
        );
        h = new AccountingHandler();
        bytes4[] memory selectors = new bytes4[](3);
        selectors[0] = h.wrap.selector;
        selectors[1] = h.transfer.selector;
        selectors[2] = h.unwrap.selector;
        targetSelector(FuzzSelector(address(h), selectors));
        targetContract(address(h));
    }

    function invariant_thresholdBalancesMatchDepositsLessSettledWithdrawals() public {
        h.checkAccounting();
    }

    function testFuzz_signatureDomains(uint64 amount) public {
        h.checkSignatureDomains(amount);
    }

    function testFuzz_transferThenWithdraw(uint8 side, uint16 amount) public {
        h.transfer(side, amount % 201);
        h.unwrap(1 - (side % 2), 49);
        h.checkAccounting();
    }
}
