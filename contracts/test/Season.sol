// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {TestFhevm, EncryptedInput, TypedValue} from "@fhevm/forge/TestFhevm.sol";
import {externalEbool, ebool, euint8, euint64} from "encrypted-types/EncryptedTypes.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {Evencup} from "../src/Evencup.sol";
import {PayoutVault, ISeason} from "../src/PayoutVault.sol";
import {TestUSD, TestConfidentialUSD} from "./mocks/Tokens.sol";

interface IAccessList {
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
    function isAllowedForDecryption(bytes32 handle) external view returns (bool);
}

/// One season with the numbers of the public demo: 64 cards, three charities, 32 seats, three rounds.
/// Cards 0-31 have a limit of one unit, cards 32-63 a limit of two.
abstract contract Season is TestFhevm {
    uint8 constant SEATS = 32;
    uint8 constant ROUNDS = 3;
    uint32 constant ROUND_LENGTH = 1 days;
    uint64 constant UNIT = 100e6;
    uint64 constant WITHDRAWAL = 96 * UNIT;

    TestUSD usd;
    TestConfidentialUSD cusd;
    Evencup cup;
    PayoutVault vault;

    Account clinic;
    Account food;
    Account refugee;
    Account operator;
    address sponsor = makeAddr("sponsor");

    function setUp() public virtual override {
        super.setUp();
        clinic = makeAccount("clinic");
        food = makeAccount("food bank");
        refugee = makeAccount("refugee project");
        operator = makeAccount("payout operator");
        usd = new TestUSD();
        cusd = new TestConfidentialUSD(usd);
        vault = new PayoutVault(IERC7984ERC20Wrapper(address(cusd)), operator.addr, sponsor, WITHDRAWAL, ROUNDS);
        cup = new Evencup(_setup());
        vm.prank(sponsor);
        vault.setSeason(ISeason(address(cup)));
    }

    function _setup() internal view virtual returns (Evencup.Setup memory s) {
        s.token = IERC7984ERC20Wrapper(address(cusd));
        s.vault = vault;
        s.charities = new address[](3);
        s.charities[0] = clinic.addr;
        s.charities[1] = food.addr;
        s.charities[2] = refugee.addr;
        s.limits = new uint8[](64);
        for (uint256 h; h < 64; ++h) {
            s.limits[h] = h < 32 ? 1 : 2;
        }
        s.unit = UNIT;
        s.seats = SEATS;
        s.rounds = ROUNDS;
        s.roundLength = ROUND_LENGTH;
        s.joinDeadline = uint64(block.timestamp + 7 days);
    }

    // ---------------------------------------------------------------- helpers

    function _join(address who) internal {
        uint256 amount = cup.contribution();
        usd.mint(who, amount);
        vm.startPrank(who);
        usd.approve(address(cup), amount);
        cup.join();
        vm.stopPrank();
    }

    function _payFloat() internal {
        uint256 amount = vault.floatAmount();
        usd.mint(sponsor, amount);
        vm.startPrank(sponsor);
        usd.approve(address(vault), amount);
        vault.payFloat();
        vm.stopPrank();
    }

    function _encrypt(uint256 mask, address who) internal returns (externalEbool[] memory ticks, bytes memory proof) {
        TypedValue[] memory values = new TypedValue[](64);
        for (uint256 h; h < 64; ++h) {
            values[h] = tvBool(mask >> h & 1 == 1);
        }
        EncryptedInput memory input = encryptValues(values, address(cup), who);
        ticks = new externalEbool[](64);
        for (uint256 h; h < 64; ++h) {
            ticks[h] = input.externalEboolAt(h);
        }
        proof = input.inputProof();
    }

    // A forge test is one transaction, but on chain each of these calls is its own. `resetHCU` starts a new count, so
    // the real limit of 20M HCU still applies to every single call.

    /// Bit h of `mask` is the tick for card h.
    function _submit(address who, uint256 mask) internal {
        (externalEbool[] memory ticks, bytes memory proof) = _encrypt(mask, who);
        resetHCU();
        vm.prank(who);
        cup.submit(ticks, proof);
    }

    function _open(uint256 a, uint256 b, uint256 c) internal {
        _join(clinic.addr);
        _join(food.addr);
        _join(refugee.addr);
        _payFloat();
        _submit(clinic.addr, a);
        _submit(food.addr, b);
        _submit(refugee.addr, c);
        resetHCU();
        cup.open();
    }

    function _close() internal {
        vm.warp(cup.nextCloseAt());
        resetHCU();
        cup.closeRound();
    }

    function _withdraw() internal {
        resetHCU();
        vm.prank(operator.addr);
        bytes32 id = vault.withdraw();
        (uint64 clear, bytes memory proof) = decryptPublicWithSignatures(cusd.unwrapAmount(id));
        assertEq(clear, WITHDRAWAL);
        cusd.finalizeUnwrap(id, clear, proof);
    }

    /// Settles the season and finalises every refund.
    function _settle() internal {
        resetHCU();
        vm.recordLogs();
        cup.settle();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] != PayoutVault.Refunded.selector) continue;
            (uint64 amount, bytes32 id) = abi.decode(logs[i].data, (uint64, bytes32));
            (uint64 clear, bytes memory proof) = decryptPublicWithSignatures(cusd.unwrapAmount(id));
            assertEq(clear, amount, "the refund is paid in full");
            cusd.finalizeUnwrap(id, clear, proof);
        }
    }

    /// A ciphertext handle carries the chain id just before its type and version bytes.
    function _isHandle(bytes32 word) internal view returns (bool) {
        return uint256(word) >> 200 != 0 && uint64(uint256(word) >> 16) == block.chainid;
    }

    /// Clear value of a handle of any type used here. The type is the second-last byte of a handle.
    function _clear(bytes32 handle) internal returns (uint256) {
        uint8 kind = uint8(uint256(handle) >> 8);
        if (kind == 0) return plaintextOf(ebool.wrap(handle)) ? 1 : 0;
        if (kind == 2) return plaintextOf(euint8.wrap(handle));
        assertEq(kind, 5, "unexpected ciphertext type");
        return plaintextOf(euint64.wrap(handle));
    }

    /// Whether anybody at all may open the value.
    function _isPublic(bytes32 handle) internal view returns (bool) {
        if (!_isHandle(handle)) return false;
        return IAccessList(ZamaConfig.getEthereumCoprocessorConfig().ACLAddress).isAllowedForDecryption(handle);
    }

    /// Whether `who` holds a lasting right to open the value.
    function _canRead(bytes32 handle, address who) internal view returns (bool) {
        if (!_isHandle(handle)) return false;
        return IAccessList(ZamaConfig.getEthereumCoprocessorConfig().ACLAddress).persistAllowed(handle, who);
    }

    /// What the payout operator reads for one card.
    function _units(uint8 round, uint256 card) internal returns (uint8) {
        return decrypt(cup.unitsOf(round)[card], address(cup), operator.key);
    }
}
