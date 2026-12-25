// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {euint8} from "encrypted-types/EncryptedTypes.sol";
import {Season} from "./Season.sol";

/// The promise, as a test: keep the clinic's list and everything public fixed, change the lists of the other two
/// charities, and compare everything the clinic can see over a whole season: every event, every withdrawal, and the
/// clear value of every ciphertext that the clinic or the public has the right to open.
///
/// Ciphertext handles are random-looking 32-byte values. They are renamed by order of first appearance, so a handle
/// that repeats in one world and not in the other still counts as a difference.
contract WhatACharitySeesTest is Season {
    /// The clinic's 16 clients: 8 cards with a limit of one unit and 8 with a limit of two.
    uint256 constant CLINIC = 0xFF_0000_00FF;
    uint256 constant FULL = type(uint32).max;
    bytes32 constant VERIFY_INPUT = keccak256("VerifyInput(address,bytes32,address,bytes,uint8,bytes32)");

    mapping(uint256 world => mapping(bytes32 word => uint256)) private _nameOf;
    uint256 private _world;
    uint256 private _names;

    bytes32 private _opened;
    bool private _leakTotals;

    event ExactTotal(uint256 units);

    struct View {
        bytes32 trace;
        bytes32 opened;
        uint256 events;
        uint256 operatorCash;
        bool accepted;
        uint256 paid; // not visible to the clinic; used by the control
    }

    function test_nobodyElseHelpsVersusEverybodyHelps() public {
        uint256 start = vm.snapshotState();
        View memory alone = _season(CLINIC, 0, 0);
        vm.revertToState(start);
        View memory shared = _season(CLINIC, CLINIC, CLINIC);
        _assertSame(alone, shared);
        // The two worlds really are different: 8 cards got a second unit in each of three rounds.
        assertEq(shared.paid - alone.paid, 3 * 8 * UNIT);
    }

    function test_anEmptyListLooksLikeAFullOne() public {
        uint256 start = vm.snapshotState();
        View memory empty = _season(CLINIC, 0, 0);
        vm.revertToState(start);
        View memory full = _season(CLINIC, FULL, FULL << 32);
        _assertSame(empty, full);
    }

    /// Also covers a list that is over its seats: the public record must not show the rejection.
    function test_anotherCharitysRejectedListIsNotVisible() public {
        uint256 start = vm.snapshotState();
        View memory valid = _season(CLINIC, 0, 0);
        vm.revertToState(start);
        View memory rejected = _season(CLINIC, type(uint64).max, 0);
        _assertSame(valid, rejected);
    }

    /// Shows that the comparison can fail: the same two worlds, but this time each exact round total is published.
    function test_control_comparisonNoticesPublishedTotals() public {
        _leakTotals = true;
        uint256 start = vm.snapshotState();
        View memory alone = _season(CLINIC, 0, 0);
        vm.revertToState(start);
        View memory shared = _season(CLINIC, CLINIC, CLINIC);
        assertEq(alone.events, shared.events);
        assertNotEq(alone.trace, shared.trace);
    }

    /// Why exact totals are dangerous: a charity that adds one card and watches the total learns about that family.
    function test_control_exactTotalsWouldGiveItAway() public {
        uint256 card = 1 << 3; // limit 1
        uint256 start = vm.snapshotState();
        uint256 before = _season(0, card, 0).paid;
        vm.revertToState(start);
        uint256 withClinic = _season(card, card, 0).paid;
        assertEq(withClinic, before, "total did not move: someone else already helps this family");
        vm.revertToState(start);
        uint256 nobody = _season(0, 0, 0).paid;
        vm.revertToState(start);
        uint256 onlyClinic = _season(card, 0, 0).paid;
        assertEq(onlyClinic - nobody, 3 * UNIT, "total moved: nobody else helps this family");
    }

    // ---------------------------------------------------------------- helpers

    function _season(uint256 a, uint256 b, uint256 c) internal returns (View memory v) {
        ++_world;
        _names = 0;
        _opened = 0;
        vm.recordLogs();
        _open(a, b, c);
        for (uint256 r; r < ROUNDS; ++r) {
            if (r > 0) {
                _submit(clinic.addr, a);
                _submit(food.addr, b);
                _submit(refugee.addr, c);
            }
            _close();
            _withdraw();
            if (_leakTotals) emit ExactTotal(_exactTotal(uint8(r + 1)));
        }
        resetHCU();
        cup.settle();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        v.events = logs.length;
        for (uint256 i; i < logs.length; ++i) {
            v.trace = _mix(v.trace, uint256(_canonical(logs[i])));
        }
        v.opened = _opened;
        v.operatorCash = usd.balanceOf(operator.addr);
        v.accepted = decrypt(cup.acceptedOf(clinic.addr), address(cup), clinic.key);
        for (uint8 r = 1; r <= ROUNDS; ++r) {
            v.paid += _exactTotal(r) * UNIT;
        }
    }

    function _exactTotal(uint8 round) internal returns (uint256 sum) {
        euint8[] memory units = cup.unitsOf(round);
        for (uint256 h; h < units.length; ++h) {
            sum += plaintextOf(units[h]);
        }
    }

    function _assertSame(View memory x, View memory y) internal pure {
        assertEq(x.events, y.events, "number of events");
        assertEq(x.trace, y.trace, "event trace");
        assertEq(x.opened, y.opened, "values the clinic or the public can open");
        assertEq(x.operatorCash, y.operatorCash, "public withdrawals");
        assertEq(x.accepted, y.accepted, "own accepted bit");
    }

    function _canonical(Vm.Log memory log) internal returns (bytes32 h) {
        h = keccak256(abi.encode(log.emitter, log.topics.length, log.topics[0], log.data.length));
        for (uint256 i = 1; i < log.topics.length; ++i) {
            h = _mix(h, _name(log.topics[i]));
        }
        bytes memory data = log.data;
        // On the real network an input proof hides its values. The local mock stores them in clear inside the proof, so
        // for this one event the proof's bytes are skipped: five fields and the proof's length are still compared.
        uint256 end = log.topics[0] == VERIFY_INPUT ? 6 * 32 : data.length;
        for (uint256 o = 32; o <= end; o += 32) {
            bytes32 word;
            assembly ("memory-safe") {
                word := mload(add(data, o))
            }
            h = _mix(h, _name(word));
        }
    }

    /// keccak256(h, x) without allocating: a season has too many words for `abi.encode`.
    function _mix(bytes32 h, uint256 x) private pure returns (bytes32 out) {
        assembly ("memory-safe") {
            mstore(0, h)
            mstore(32, x)
            out := keccak256(0, 64)
        }
    }

    /// Small values (addresses, numbers) are kept. Handles are replaced by their order of appearance.
    function _name(bytes32 word) internal returns (uint256) {
        if (uint256(word) < 1 << 200) return uint256(word);
        uint256 known = _nameOf[_world][word];
        if (known == 0) {
            known = ++_names;
            _nameOf[_world][word] = known;
            if (_isPublic(word) || _canRead(word, clinic.addr)) _opened = _mix(_opened, _clear(word));
        }
        return (1 << 255) | known;
    }
}
