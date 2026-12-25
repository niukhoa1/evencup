// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {externalEbool, ebool, euint8} from "encrypted-types/EncryptedTypes.sol";
import {EncryptedInput, TypedValue} from "@fhevm/forge/TestFhevm.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {Evencup} from "../src/Evencup.sol";
import {PayoutVault, ISeason} from "../src/PayoutVault.sol";
import {Season} from "./Season.sol";

contract EvencupTest is Season {
    uint256 constant CARD_1 = 1 << 5; // limit 1
    uint256 constant CARD_2 = 1 << 40; // limit 2

    // ------------------------------------------------------------ the promise

    function test_threeOffersAreCappedAtTheLimit() public {
        uint256 both = CARD_1 | CARD_2;
        _open(both, both, both);
        _close();
        assertEq(_units(1, 5), 1);
        assertEq(_units(1, 40), 2);
        assertEq(_units(1, 6), 0);
        // 28,800 float + three units
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(vault))), 3 * WITHDRAWAL + 3 * UNIT);
    }

    function test_paysExactlyWhatWasOfferedBelowTheLimit() public {
        _open(CARD_2, 0, 0);
        _close();
        assertEq(_units(1, 40), 1);
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(vault))), 3 * WITHDRAWAL + UNIT);
    }

    function testFuzz_everyCardIsMinOfVotesAndLimit(uint64 a, uint64 b, uint64 c) public {
        uint256 ma = _trim(a);
        uint256 mb = _trim(b);
        uint256 mc = _trim(c);
        _open(ma, mb, mc);
        _close();
        euint8[] memory got = cup.unitsOf(1);
        uint256 sum;
        for (uint256 h; h < 64; ++h) {
            uint256 votes = (ma >> h & 1) + (mb >> h & 1) + (mc >> h & 1);
            uint256 limit = h < 32 ? 1 : 2;
            uint256 want = votes < limit ? votes : limit;
            assertEq(plaintextOf(got[h]), want);
            sum += want;
        }
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(vault))), 3 * WITHDRAWAL + sum * UNIT);
    }

    /// The dearest round: 96 units. The pot must cover it every time, in every round.
    function test_potCoversTheDearestSeason() public {
        uint256 low = type(uint32).max;
        uint256 high = low << 32;
        _open(low, high, high);
        for (uint256 r; r < ROUNDS; ++r) {
            _close();
        }
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(vault))), 6 * WITHDRAWAL);
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(cup))), 0);
        assertEq(uint8(cup.phase()), uint8(Evencup.Phase.Finished));
    }

    // ------------------------------------------------------------- seat check

    function test_tooManyTicksKeepTheLastValidList() public {
        _open(CARD_2, 0, 0);
        _submit(clinic.addr, uint256(type(uint32).max) << 1 | 1 << 60 | 1); // 33 or more
        assertFalse(decrypt(cup.acceptedOf(clinic.addr), address(cup), clinic.key));
        _close();
        assertEq(_units(1, 40), 1);
        assertEq(_units(1, 60), 0);
    }

    function test_allSeatsAreUsable() public {
        _open(type(uint32).max, 0, 0);
        assertTrue(decrypt(cup.acceptedOf(clinic.addr), address(cup), clinic.key));
        _close();
        assertEq(_units(1, 31), 1);
    }

    function test_allCardsTickedIsRejected() public {
        _open(type(uint64).max, 0, 0);
        assertFalse(decrypt(cup.acceptedOf(clinic.addr), address(cup), clinic.key));
        _close();
        assertEq(_units(1, 0), 0);
    }

    function test_missingListReusesTheLastOneAndSaysSo() public {
        _open(CARD_2, 0, 0);
        _close();
        _submit(food.addr, 0);
        _submit(refugee.addr, 0);
        vm.warp(cup.nextCloseAt());
        resetHCU();
        vm.expectEmit(address(cup));
        emit Evencup.ListReused(clinic.addr, 2);
        cup.closeRound();
        assertEq(_units(2, 40), 1);
    }

    function test_newListReplacesTheOldOne() public {
        _open(CARD_2, 0, 0);
        _submit(clinic.addr, CARD_1);
        _close();
        assertEq(_units(1, 40), 0);
        assertEq(_units(1, 5), 1);
    }

    // ------------------------------------------------------------ bad inputs

    function test_listNeedsAProof() public {
        _join(clinic.addr);
        vm.expectRevert(Evencup.ProofRequired.selector);
        vm.prank(clinic.addr);
        cup.submit(new externalEbool[](64), "");
    }

    function test_listMustCoverTheWholeRoster() public {
        _join(clinic.addr);
        vm.expectRevert(Evencup.BadList.selector);
        vm.prank(clinic.addr);
        cup.submit(new externalEbool[](63), hex"01");
    }

    function test_proofOfAnotherSenderIsRejected() public {
        _join(clinic.addr);
        _join(food.addr);
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(CARD_1, clinic.addr);
        vm.expectRevert();
        vm.prank(food.addr);
        cup.submit(ticks, proof);
    }

    /// The same ciphertext again would show everybody that the list did not change.
    function test_sameCiphertextTwiceIsRejected() public {
        _join(clinic.addr);
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(CARD_1, clinic.addr);
        vm.startPrank(clinic.addr);
        cup.submit(ticks, proof);
        vm.expectRevert(Evencup.SameListAgain.selector);
        cup.submit(ticks, proof);
        vm.stopPrank();
        _submit(clinic.addr, 0);
        vm.startPrank(clinic.addr);
        vm.expectRevert(Evencup.SameListAgain.selector);
        cup.submit(ticks, proof);
        vm.stopPrank();
    }

    function test_strangersAndUnpaidCharitiesCannotSubmit() public {
        vm.expectRevert(Evencup.NotCharity.selector);
        cup.submit(new externalEbool[](64), hex"01");
        vm.expectRevert(Evencup.NotPaid.selector);
        vm.prank(clinic.addr);
        cup.submit(new externalEbool[](64), hex"01");
    }

    // ------------------------------------------------------------ who can read

    function test_onlyTheOperatorOpensAmounts() public {
        _open(CARD_1, CARD_1, 0);
        _close();
        euint8 pay = cup.unitsOf(1)[5];
        assertTrue(_canRead(euint8.unwrap(pay), operator.addr));
        address[6] memory others =
            [clinic.addr, food.addr, refugee.addr, sponsor, address(vault), address(this)];
        for (uint256 i; i < others.length; ++i) {
            assertFalse(_canRead(euint8.unwrap(pay), others[i]));
        }
    }

    function test_acceptedBitBelongsToItsCharity() public {
        _open(CARD_1, 0, 0);
        bytes32 bit = ebool.unwrap(cup.acceptedOf(clinic.addr));
        assertTrue(_canRead(bit, clinic.addr));
        assertFalse(_canRead(bit, food.addr));
        assertFalse(_canRead(bit, operator.addr));
    }

    /// Every ciphertext that appears in the public record of a whole season, and who may open it. Nothing else may be
    /// readable: not the votes above the limit, not a total, not a list.
    function test_completeListOfReadRights() public {
        vm.recordLogs();
        _open(CARD_1 | CARD_2, CARD_2, CARD_2);
        for (uint256 r; r < ROUNDS; ++r) {
            if (r > 0) {
                _submit(clinic.addr, CARD_1 | CARD_2);
                _submit(food.addr, CARD_2);
                _submit(refugee.addr, CARD_2);
            }
            _close();
            _withdraw();
            euint8[] memory units = cup.unitsOf(uint8(r + 1));
            for (uint256 h; h < 64; ++h) {
                _expected[euint8.unwrap(units[h])] = operator.addr;
            }
        }
        resetHCU();
        cup.settle();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            for (uint256 t = 1; t < logs[i].topics.length; ++t) {
                _checkRights(logs[i].topics[t]);
            }
            bytes memory data = logs[i].data;
            for (uint256 o = 32; o <= data.length; o += 32) {
                bytes32 word;
                assembly ("memory-safe") {
                    word := mload(add(data, o))
                }
                _checkRights(word);
            }
        }
        assertEq(_operatorReads, 64 * uint256(ROUNDS), "operator: the capped units of every card");
        assertEq(_charityReads, 3 * uint256(ROUNDS), "charities: one accepted bit per list");
        assertEq(_publicReads, uint256(ROUNDS) + 1, "public: the constant withdrawals and the sponsor's refund");
    }

    mapping(bytes32 handle => address) private _expected;
    mapping(bytes32 handle => bool) private _seen;
    uint256 private _operatorReads;
    uint256 private _charityReads;
    uint256 private _publicReads;

    function _checkRights(bytes32 handle) internal {
        if (!_isHandle(handle) || _seen[handle]) return;
        _seen[handle] = true;
        if (_isPublic(handle)) {
            ++_publicReads;
            uint256 value = _clear(handle);
            assertTrue(value == WITHDRAWAL || value == ROUNDS * WITHDRAWAL, "only constants are public");
        }
        if (_canRead(handle, operator.addr) && !_isPublic(handle)) {
            ++_operatorReads;
            assertEq(_expected[handle], operator.addr, "operator reads capped units only");
        }
        address[3] memory all = [clinic.addr, food.addr, refugee.addr];
        for (uint256 i; i < 3; ++i) {
            if (!_canRead(handle, all[i])) continue;
            ++_charityReads;
            assertEq(uint8(uint256(handle) >> 8), 0, "a charity reads a yes/no only");
            assertEq(_clear(handle), 1, "its own accepted bit");
            for (uint256 k; k < 3; ++k) {
                if (k != i) assertFalse(_canRead(handle, all[k]));
            }
        }
        assertFalse(_canRead(handle, sponsor), "sponsor reads nothing");
        assertFalse(_canRead(handle, address(this)), "deployer reads nothing");
    }

    /// Ticks are private storage without a getter; read the raw slots and check that no party may open them.
    function test_nobodyCanOpenStoredTicks() public {
        vm.record();
        _open(CARD_1, CARD_2, 0);
        (, bytes32[] memory writes) = vm.accesses(address(cup));
        uint256 checked;
        address[6] memory all = [clinic.addr, food.addr, refugee.addr, operator.addr, sponsor, address(vault)];
        bytes32 bitA = ebool.unwrap(cup.acceptedOf(clinic.addr));
        bytes32 bitB = ebool.unwrap(cup.acceptedOf(food.addr));
        bytes32 bitC = ebool.unwrap(cup.acceptedOf(refugee.addr));
        for (uint256 i; i < writes.length; ++i) {
            bytes32 v = vm.load(address(cup), writes[i]);
            if (v == bitA || v == bitB || v == bitC || !_canRead(v, address(cup))) continue;
            ++checked;
            for (uint256 k; k < all.length; ++k) {
                assertFalse(_canRead(v, all[k]));
            }
        }
        assertEq(checked, 3 * 64);
    }

    // --------------------------------------------------------- season and money

    function test_openNeedsEveryFirstList() public {
        _join(clinic.addr);
        _join(food.addr);
        _join(refugee.addr);
        _payFloat();
        _submit(clinic.addr, CARD_1);
        _submit(food.addr, 0);
        vm.expectRevert(abi.encodeWithSelector(Evencup.MissingFirstList.selector, refugee.addr));
        cup.open();
    }

    function test_openNeedsTheFloat() public {
        _join(clinic.addr);
        _join(food.addr);
        _join(refugee.addr);
        _submit(clinic.addr, 0);
        _submit(food.addr, 0);
        _submit(refugee.addr, 0);
        vm.expectRevert(PayoutVault.WrongState.selector);
        cup.open();
    }

    function test_refundsWhenTheSeasonNeverOpens() public {
        _join(clinic.addr);
        _payFloat();
        vm.expectRevert(Evencup.TooEarly.selector);
        vm.prank(clinic.addr);
        cup.leave();
        vm.warp(cup.joinDeadline() + 1);
        vm.prank(clinic.addr);
        cup.leave();
        vm.prank(sponsor);
        vault.returnFloat();
        assertEq(usd.balanceOf(clinic.addr), cup.contribution());
        assertEq(usd.balanceOf(sponsor), vault.floatAmount());
    }

    function test_roundsCannotCloseEarlyOrTooOften() public {
        _open(0, 0, 0);
        vm.expectRevert(Evencup.TooEarly.selector);
        cup.closeRound();
        for (uint256 r; r < ROUNDS; ++r) {
            _close();
        }
        vm.expectRevert(Evencup.WrongPhase.selector);
        cup.closeRound();
    }

    /// Nobody was helped, yet every withdrawal pays the same public amount.
    function test_constantWithdrawalWorksInAnEmptySeason() public {
        _open(0, 0, 0);
        for (uint256 r; r < ROUNDS; ++r) {
            _close();
            _withdraw();
            assertEq(usd.balanceOf(operator.addr), (r + 1) * WITHDRAWAL);
        }
        vm.expectRevert(PayoutVault.WrongState.selector);
        vm.prank(operator.addr);
        vault.withdraw();
    }

    /// If the operator disappears, anybody can still trigger the withdrawal, and only the operator is paid.
    function test_anybodyCanTriggerTheWithdrawal() public {
        _open(0, 0, 0);
        _close();
        resetHCU();
        bytes32 id = vault.withdraw();
        assertEq(cusd.unwrapRequester(id), operator.addr);
    }

    /// Whatever the lists were, the same public amounts go back and nothing stays behind.
    function testFuzz_settlingReturnsEverythingAndSaysNothing(uint64 a, uint64 b, uint64 c) public {
        _open(_trim(a), _trim(b), _trim(c));
        for (uint256 r; r < ROUNDS; ++r) {
            _close();
            _withdraw();
        }
        _settle();
        assertEq(usd.balanceOf(sponsor), vault.floatAmount());
        assertEq(usd.balanceOf(operator.addr), ROUNDS * WITHDRAWAL);
        _assertNothingLeft();
        vm.expectRevert(Evencup.WrongPhase.selector);
        cup.settle();
        vm.expectRevert(PayoutVault.WrongState.selector);
        vault.withdraw();
    }

    function test_settlingWaitsForTheSeasonAndItsWithdrawals() public {
        _open(CARD_1, 0, 0);
        _close();
        vm.expectRevert(Evencup.WrongPhase.selector);
        cup.settle();
        _close();
        _close();
        _withdraw();
        _withdraw();
        vm.expectRevert(Evencup.WithdrawalsPending.selector);
        cup.settle();
        _withdraw();
        _settle();
        _assertNothingLeft();
    }

    /// The operator disappears after one round. Only that round is lost to it; the rest goes back.
    function test_unanimousVoteEndsEarlyAndRefunds() public {
        _open(CARD_1 | CARD_2, CARD_2, 0);
        _close();
        address[3] memory all = [clinic.addr, food.addr, refugee.addr];
        for (uint256 i; i < 3; ++i) {
            assertEq(uint8(cup.phase()), uint8(Evencup.Phase.Running));
            vm.prank(all[i]);
            cup.voteToEnd();
            if (i == 0) {
                vm.expectRevert(Evencup.AlreadyVoted.selector);
                vm.prank(all[i]);
                cup.voteToEnd();
            }
        }
        assertEq(uint8(cup.phase()), uint8(Evencup.Phase.Finished));
        vm.warp(cup.nextCloseAt());
        vm.expectRevert(Evencup.WrongPhase.selector);
        cup.closeRound();
        _withdraw();
        _settle();
        assertEq(usd.balanceOf(sponsor), vault.floatAmount());
        for (uint256 i; i < 3; ++i) {
            assertEq(usd.balanceOf(all[i]), 2 * WITHDRAWAL / 3);
        }
        _assertNothingLeft();
    }

    /// When the pot does not divide by the number of charities, the last few units must not stay behind.
    function test_remainderIsPaidOutToo() public {
        Evencup.Setup memory s = _setup();
        s.charities = _addresses(7);
        s.limits = new uint8[](8);
        for (uint256 h; h < 8; ++h) {
            s.limits[h] = 1;
        }
        s.seats = 8;
        s.unit = 1e6;
        vault = new PayoutVault(s.token, operator.addr, sponsor, 8e6, ROUNDS);
        s.vault = vault;
        cup = new Evencup(s);
        vm.prank(sponsor);
        vault.setSeason(ISeason(address(cup)));
        _payFloat();
        for (uint256 i; i < 7; ++i) {
            _join(s.charities[i]);
            TypedValue[] memory values = new TypedValue[](8);
            for (uint256 h; h < 8; ++h) {
                values[h] = tvBool(h == i);
            }
            EncryptedInput memory input = encryptValues(values, address(cup), s.charities[i]);
            externalEbool[] memory ticks = new externalEbool[](8);
            for (uint256 h; h < 8; ++h) {
                ticks[h] = input.externalEboolAt(h);
            }
            bytes memory proof = input.inputProof();
            resetHCU();
            vm.prank(s.charities[i]);
            cup.submit(ticks, proof);
        }
        resetHCU();
        cup.open();
        _close();
        resetHCU();
        bytes32 id = vault.withdraw();
        (uint64 clear, bytes memory sig) = decryptPublicWithSignatures(cusd.unwrapAmount(id));
        cusd.finalizeUnwrap(id, clear, sig);
        for (uint256 i; i < 7; ++i) {
            vm.prank(s.charities[i]);
            cup.voteToEnd();
        }
        _settle();
        // 7 x 24 paid in, 8 withdrawn: 160 tokens for 7 charities leave a remainder of 1 unit.
        assertEq(usd.balanceOf(sponsor), vault.floatAmount() + 160e6 % 7);
        assertGt(uint256(160e6) % 7, 0);
        _assertNothingLeft();
    }

    function test_operatorCannotBeTheSponsor() public {
        IERC7984ERC20Wrapper token = cup.token();
        vm.expectRevert(PayoutVault.BadSetup.selector);
        new PayoutVault(token, sponsor, sponsor, WITHDRAWAL, ROUNDS);
    }

    function _assertNothingLeft() internal {
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(cup))), 0);
        assertEq(plaintextOf(cusd.confidentialBalanceOf(address(vault))), 0);
        assertEq(usd.balanceOf(address(cusd)), 0);
    }

    function test_noWithdrawalBeforeARoundCloses() public {
        _open(0, 0, 0);
        vm.expectRevert(PayoutVault.WrongState.selector);
        vault.withdraw();
        _close();
        _withdraw();
        vm.expectRevert(PayoutVault.WrongState.selector);
        vault.withdraw();
    }

    function test_strangersCannotVoteOrTouchTheVault() public {
        vm.expectRevert(Evencup.NotCharity.selector);
        cup.voteToEnd();
        vm.expectRevert(Evencup.WrongPhase.selector);
        vm.prank(clinic.addr);
        cup.voteToEnd();
        vm.expectRevert(PayoutVault.NotAllowed.selector);
        vault.refund(new address[](3), WITHDRAWAL);
        vm.expectRevert(PayoutVault.NotAllowed.selector);
        vault.payFloat();
        vm.expectRevert(PayoutVault.NotAllowed.selector);
        vault.returnFloat();
        vm.expectRevert(PayoutVault.NotAllowed.selector);
        vault.lock();
        vm.expectRevert(PayoutVault.NotAllowed.selector);
        vault.setSeason(ISeason(address(cup)));
    }

    // ------------------------------------------------------------------ setup

    function test_setupRulesAreEnforced() public {
        Evencup.Setup memory s = _setup();
        s.charities[1] = s.charities[0];
        _expectBadSetup(s, "same charity twice");
        s = _setup();
        s.charities[0] = operator.addr;
        _expectBadSetup(s, "operator is a charity");
        s = _setup();
        s.charities[0] = sponsor;
        _expectBadSetup(s, "sponsor is a charity");
        s = _setup();
        s.charities = new address[](2);
        s.charities[0] = clinic.addr;
        s.charities[1] = food.addr;
        _expectBadSetup(s, "only two charities");
        s = _setup();
        s.limits[0] = 2;
        _expectGoodSetup(s, WITHDRAWAL, ROUNDS); // 3 x 32 seats still decide the dearest round
        s.limits[0] = 0;
        _expectBadSetup(s, "card without a limit");
        s = _setup();
        s.unit = UNIT + 1;
        _expectBadSetup(s, "withdrawal is not the dearest round");
        s = _setup();
        s.rounds = ROUNDS + 1;
        _expectBadSetup(s, "vault covers fewer rounds");
        s = _setup();
        s.seats = 65;
        _expectBadSetup(s, "more seats than cards");
        s = _setup();
        s.joinDeadline = uint64(block.timestamp + 91 days);
        _expectBadSetup(s, "join deadline too far away");
        s = _setup();
        s.roundLength = 61 days;
        _expectBadSetup(s, "round too long");
    }

    /// The round total is added in 8 bits. 64 cards with a limit of 4 could reach 256.
    function test_roundTotalCannotWrap() public {
        Evencup.Setup memory s = _setup();
        s.charities = _addresses(5);
        s.seats = 64;
        for (uint256 h; h < 64; ++h) {
            s.limits[h] = 4;
        }
        PayoutVault v = new PayoutVault(s.token, operator.addr, sponsor, 256 * UNIT, ROUNDS);
        s.vault = v;
        _expectBadSetup(s, "8-bit total");
        s.limits[0] = 3;
        _expectGoodSetup(s, 255 * UNIT, ROUNDS);
    }

    /// More listed values than this would not fit in one closing transaction.
    function test_seasonSizeIsCapped() public {
        Evencup.Setup memory s = _setup();
        s.seats = 1;
        s.charities = _addresses(6);
        PayoutVault v = new PayoutVault(s.token, operator.addr, sponsor, 6 * UNIT, ROUNDS);
        s.vault = v;
        _expectBadSetup(s, "6 x 64 values");
        s.charities = _addresses(5);
        _expectGoodSetup(s, 5 * UNIT, ROUNDS);
    }

    // ------------------------------------------------------------------- cost

    function test_costOfTheHeaviestCalls() public {
        _join(clinic.addr);
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(type(uint32).max, clinic.addr);
        resetHCU();
        vm.prank(clinic.addr);
        cup.submit(ticks, proof);
        FhevmHCUMeter memory m = lastHCU();
        emit log_named_uint("submit HCU  ", m.transaction);
        emit log_named_uint("submit depth", m.maxHandle);
        assertLt(m.transaction, 16_000_000);
        assertLt(m.maxHandle, 3_000_000);
    }

    function test_costOfClose() public {
        _open(type(uint32).max, type(uint32).max, type(uint32).max);
        vm.warp(cup.nextCloseAt());
        resetHCU();
        cup.closeRound();
        FhevmHCUMeter memory m = lastHCU();
        emit log_named_uint("close HCU   ", m.transaction);
        emit log_named_uint("close depth ", m.maxHandle);
        assertLt(m.transaction, 16_000_000);
        assertLt(m.maxHandle, 3_000_000);
    }

    // ---------------------------------------------------------------- helpers

    function _addresses(uint256 n) internal pure returns (address[] memory a) {
        a = new address[](n);
        for (uint256 i; i < n; ++i) {
            a[i] = address(uint160(0xC0000 + i));
        }
    }

    function _expectBadSetup(Evencup.Setup memory s, string memory why) internal {
        try new Evencup(s) {
            fail(why);
        } catch (bytes memory reason) {
            assertEq(bytes4(reason), Evencup.BadSetup.selector, why);
        }
    }

    /// The same setup with a fitting vault must be accepted, so that a refusal has only the tested reason.
    function _expectGoodSetup(Evencup.Setup memory s, uint64 withdrawal, uint8 rounds) internal {
        s.vault = new PayoutVault(s.token, operator.addr, sponsor, withdrawal, rounds);
        new Evencup(s);
    }

    /// Keeps at most 32 ticks.
    function _trim(uint256 mask) internal pure returns (uint256 out) {
        uint256 n;
        for (uint256 h; h < 64 && n < 32; ++h) {
            if (mask >> h & 1 == 1) {
                out |= 1 << h;
                ++n;
            }
        }
    }
}
