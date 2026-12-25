// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface ISeason {
    function closedRounds() external view returns (uint8);
    function vault() external view returns (address);
}

/// @title Holds the round payments and lets money out in one public, constant amount
/// @notice Cashing out a confidential token publishes the amount. An exact round total would let one charity test
///         whether a family is helped elsewhere. This vault can only withdraw the same amount once per closed round,
///         and a float paid in advance guarantees that the withdrawal always succeeds.
contract PayoutVault is ZamaMultiChainConfig {
    using SafeERC20 for IERC20;

    IERC7984ERC20Wrapper public immutable token;
    IERC20 public immutable underlying;
    address public immutable operator;
    /// @notice Pays the float and gets all of it back when the season is settled.
    address public immutable sponsor;
    /// @notice Public amount of every withdrawal, in confidential token units.
    uint64 public immutable withdrawal;
    uint8 public immutable rounds;

    ISeason public season;
    bool public floatPaid;
    bool public locked;
    bool public refunded;
    uint8 public withdrawals;

    event FloatPaid(uint256 amount);
    event FloatReturned(uint256 amount);
    event Withdrawn(uint8 indexed round, bytes32 requestId);
    event Refunded(address indexed to, uint64 amount, bytes32 requestId);

    error BadSetup();
    error NotAllowed();
    error WrongState();

    constructor(IERC7984ERC20Wrapper token_, address operator_, address sponsor_, uint64 withdrawal_, uint8 rounds_) {
        if (operator_ == address(0) || sponsor_ == address(0) || withdrawal_ == 0 || rounds_ == 0) revert BadSetup();
        // The operator reads amounts and the sponsor reads nothing, so they must differ.
        if (operator_ == sponsor_) revert BadSetup();
        token = token_;
        underlying = IERC20(token_.underlying());
        operator = operator_;
        sponsor = sponsor_;
        withdrawal = withdrawal_;
        rounds = rounds_;
    }

    /// @notice The sponsor ties the vault to one season contract, once.
    function setSeason(ISeason season_) external {
        if (msg.sender != sponsor) revert NotAllowed();
        if (address(season) != address(0) || season_.vault() != address(this)) revert WrongState();
        season = season_;
    }

    /// @notice All withdrawals of a season, in underlying tokens.
    function floatAmount() public view returns (uint256) {
        return uint256(withdrawal) * rounds * token.rate();
    }

    function payFloat() external {
        if (msg.sender != sponsor) revert NotAllowed();
        if (floatPaid) revert WrongState();
        floatPaid = true;
        emit FloatPaid(floatAmount());
        underlying.safeTransferFrom(msg.sender, address(this), floatAmount());
    }

    /// @notice Returns the float while the season has not opened.
    function returnFloat() external {
        if (msg.sender != sponsor) revert NotAllowed();
        if (!floatPaid || locked) revert WrongState();
        floatPaid = false;
        emit FloatReturned(floatAmount());
        underlying.safeTransfer(sponsor, floatAmount());
    }

    /// @notice Called by the season contract when it opens.
    function lock() external {
        if (msg.sender != address(season)) revert NotAllowed();
        if (!floatPaid || locked) revert WrongState();
        locked = true;
        underlying.forceApprove(address(token), floatAmount());
        token.wrap(address(this), floatAmount());
    }

    /// @notice Withdraws the constant amount to the operator, once per closed round. Anyone may call it, so the vault
    ///         cannot get stuck.
    function withdraw() external returns (bytes32 requestId) {
        if (refunded || !locked || withdrawals >= season.closedRounds()) revert WrongState();
        uint8 round = ++withdrawals;
        requestId = _payOut(operator, withdrawal);
        emit Withdrawn(round, requestId);
    }

    /// @notice Called by the season contract when it settles, after it has sent its own leftover here. Returns the
    ///         whole float to the sponsor and splits the rest equally between the charities.
    /// @dev Every amount follows from public numbers only. The vault never learns or publishes what the rounds cost.
    /// @param contribution What each charity paid, in confidential token units.
    function refund(address[] calldata charities, uint64 contribution) external {
        if (msg.sender != address(season)) revert NotAllowed();
        if (!locked || refunded) revert WrongState();
        refunded = true;
        uint64 n = uint64(charities.length);
        // The pot covers every withdrawal (see the season's constructor), so this cannot underflow.
        uint64 rest = contribution * n - withdrawal * withdrawals;
        uint64 share = rest / n;
        // A remainder of less than one token unit per charity goes to the sponsor, so that nothing stays behind.
        uint64 toSponsor = withdrawal * rounds + rest % n;
        emit Refunded(sponsor, toSponsor, _payOut(sponsor, toSponsor));
        if (share == 0) return;
        for (uint256 i; i < charities.length; ++i) {
            emit Refunded(charities[i], share, _payOut(charities[i], share));
        }
    }

    /// @dev Cashes out a public amount. The money arrives when the token's public decryption is finalised.
    function _payOut(address to, uint64 value) private returns (bytes32 requestId) {
        euint64 amount = FHE.asEuint64(value);
        FHE.allowTransient(amount, address(token));
        requestId = token.unwrap(address(this), to, externalEuint64.wrap(euint64.unwrap(amount)), "");
    }
}
