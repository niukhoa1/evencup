// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEbool, ebool} from "encrypted-types/EncryptedTypes.sol";
import {Evencup} from "../src/Evencup.sol";
import {PayoutVault, ISeason} from "../src/PayoutVault.sol";
import {PracticeSeat} from "../src/PracticeSeat.sol";
import {Season} from "./Season.sol";
import {Vm} from "forge-std/Vm.sol";

/// A season in which the clinic is a practice seat. The other two charities use their own wallets.
contract PracticeSeatTest is Season {
    PracticeSeat seat;
    Account visitor;
    Account other;

    uint256 constant FULL = 0xffffffff; // 32 cards, as many as there are seats

    function setUp() public override {
        super.setUp();
        visitor = makeAccount("visitor");
        other = makeAccount("another visitor");
        seat = new PracticeSeat(address(this));
        vault = new PayoutVault(cup.token(), operator.addr, sponsor, WITHDRAWAL, ROUNDS);
        Evencup.Setup memory s = _setup();
        s.charities[0] = address(seat);
        cup = new Evencup(s);
        vm.prank(sponsor);
        vault.setSeason(ISeason(address(cup)));

        usd.mint(address(seat), cup.contribution());
        seat.sit(cup);
        _join(food.addr);
        _join(refugee.addr);
        _payFloat();
        _send(address(this), FULL);
        _submit(food.addr, 0);
        _submit(refugee.addr, 0);
        resetHCU();
        cup.open();
    }

    /// Encrypts for the season with the seat as the sender, as the site does, and sends it as `who`.
    function _send(address who, uint256 mask) private {
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(mask, address(seat));
        resetHCU();
        vm.prank(who);
        seat.send(ticks, proof);
    }

    function _answer(Account memory who) private returns (bool) {
        return decrypt(seat.answerOf(who.addr), address(seat), who.key);
    }

    function test_anybodyCanSendAListAndTheLastOneCounts() public {
        _send(visitor.addr, 1);
        _send(other.addr, 2);
        _close();
        assertEq(_units(1, 0), 0, "replaced");
        assertEq(_units(1, 1), 1, "the last list");
        assertEq(cup.lastListRound(address(seat)), 1);
    }

    function test_onlyTheSenderCanOpenTheAnswer() public {
        _send(visitor.addr, 1);
        assertTrue(_answer(visitor));
        bytes32 answer = ebool.unwrap(seat.answerOf(visitor.addr));
        assertTrue(_canRead(answer, visitor.addr));
        address[6] memory rest = [other.addr, operator.addr, sponsor, food.addr, refugee.addr, address(this)];
        for (uint256 i; i < rest.length; ++i) assertFalse(_canRead(answer, rest[i]));
        assertFalse(_isPublic(answer));
    }

    function test_aListOverTheSeatsIsIgnoredAndOnlyItsSenderFindsOut() public {
        _send(visitor.addr, 1 << 40);
        _send(other.addr, FULL << 1 | 1); // 33 cards
        assertTrue(_answer(visitor));
        assertFalse(_answer(other));
        _close();
        assertEq(_units(1, 40), 1, "the last valid list stays");
        assertEq(_units(1, 0), 0);
    }

    /// All visitors share the seat, so the proof of one is valid for another. Repeating one sealed answer 33 times
    /// would turn "was it within the seats?" into "was this card ticked?".
    function test_nobodyCanQuestionTheListOfAnotherVisitor() public {
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(1 << 40, address(seat));
        resetHCU();
        vm.prank(visitor.addr);
        seat.send(ticks, proof);

        externalEbool[] memory question = new externalEbool[](64);
        for (uint256 h; h < 64; ++h) question[h] = ticks[h < 33 ? 40 : 0];
        resetHCU();
        vm.prank(other.addr);
        vm.expectRevert(PracticeSeat.OtherOrder.selector);
        seat.send(question, proof);

        (ticks[40], ticks[41]) = (ticks[41], ticks[40]);
        vm.prank(other.addr);
        vm.expectRevert(PracticeSeat.OtherOrder.selector);
        seat.send(ticks, proof);

        (ticks[40], ticks[41]) = (ticks[41], ticks[40]);
        resetHCU();
        vm.prank(other.addr);
        vm.expectRevert(Evencup.SameListAgain.selector);
        seat.send(ticks, proof);
    }

    /// A copy that overtakes the original gets the one answer about the seats, and nothing about a card.
    function test_aCopyThatComesFirstOnlyGetsTheOneAnswer() public {
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(1 << 40, address(seat));
        resetHCU();
        vm.recordLogs();
        vm.prank(other.addr);
        seat.send(ticks, proof);
        assertEq(_allowedTo(other.addr), 1, "one value");
        assertTrue(_answer(other));

        resetHCU();
        vm.prank(visitor.addr);
        vm.expectRevert(Evencup.SameListAgain.selector);
        seat.send(ticks, proof);
    }

    /// How many values the access list opened to `who` since the logs were recorded.
    function _allowedTo(address who) private view returns (uint256 n) {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == keccak256("Allowed(address,address,bytes32)") && logs[i].topics[2] == bytes32(uint256(uint160(who)))) ++n;
        }
    }

    function test_aListSealedForSomebodyElseIsRefused() public {
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(1, visitor.addr);
        vm.prank(visitor.addr);
        vm.expectRevert();
        seat.send(ticks, proof);
    }

    function test_onlyTheKeeperChoosesTheSeasonAndOnlyOnce() public {
        vm.expectRevert(PracticeSeat.AlreadySeated.selector);
        seat.sit(cup);
        PracticeSeat empty = new PracticeSeat(address(this));
        vm.prank(visitor.addr);
        vm.expectRevert(PracticeSeat.NotAllowed.selector);
        empty.sit(cup);
    }
}
