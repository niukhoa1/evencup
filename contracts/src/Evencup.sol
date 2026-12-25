// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEbool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {PayoutVault} from "./PayoutVault.sol";

/// @title Evencup: a shared top-up that never tells a charity who else helped
/// @notice Every charity sends one encrypted yes/no for every card on the roster. Each round the contract adds the
///         lists, caps every card at its public limit and pays one encrypted total to a payout vault.
/// @dev There is no owner, no upgrade path and no function that grants read access after the fact. Read access is
///      granted in exactly two places: `submit` (a charity reads its own accepted bit) and `closeRound` (the payout
///      operator reads the capped units of every card).
contract Evencup is ZamaMultiChainConfig {
    using SafeERC20 for IERC20;

    uint256 public constant MIN_CHARITIES = 3;
    /// @dev FHE.sum has its cheapest price band up to 10 values.
    uint256 public constant MAX_CHARITIES = 10;
    /// @dev One input proof and one transaction carry a whole list.
    uint256 public constant MAX_CARDS = 64;
    /// @dev Charities x cards. More would not fit in one `closeRound` under the chain's gas limit per transaction.
    uint256 public constant MAX_LISTED_VALUES = 320;
    /// @dev Also catch times given in milliseconds, which would lock the contributions for ages.
    uint256 public constant MAX_JOIN_TIME = 90 days;
    uint256 public constant MAX_ROUND_LENGTH = 60 days;

    enum Phase {
        Joining,
        Running,
        Finished
    }

    IERC7984ERC20Wrapper public immutable token;
    IERC20 public immutable underlying;
    PayoutVault public immutable vault;
    /// @notice The person or service that opens the capped amounts and pays the families.
    address public immutable operator;
    /// @notice Value of one unit, in confidential token units.
    uint64 public immutable unit;
    /// @notice Most cards one charity may tick in a round. Equal for all charities.
    uint8 public immutable seats;
    uint8 public immutable rounds;
    uint32 public immutable roundLength;
    /// @notice After this time a season that has not opened can be left with a refund.
    uint64 public immutable joinDeadline;

    address[] private _charities;
    uint8[] private _limits;

    Phase public phase;
    uint8 public closedRounds;
    uint64 public nextCloseAt;

    mapping(address charity => bool) public isCharity;
    mapping(address charity => bool) public hasPaid;
    /// @notice Round (1-based) for which the charity last sent a list; 0 if it never did.
    mapping(address charity => uint8) public lastListRound;
    mapping(address charity => bool) public votedToEnd;
    uint8 public votesToEnd;
    bool public settled;

    /// @dev Last valid list of each charity. Only this contract can use these values.
    mapping(address charity => mapping(uint256 card => ebool)) private _ticks;
    mapping(address charity => ebool) private _accepted;
    mapping(address charity => mapping(bytes32 input => bool)) private _usedInput;
    mapping(uint256 round => mapping(uint256 card => euint8)) private _units;

    event Joined(address indexed charity);
    event Left(address indexed charity);
    event Opened(uint64 firstCloseAt);
    event ListReceived(address indexed charity, uint8 indexed round);
    event ListReused(address indexed charity, uint8 indexed round);
    event RoundClosed(uint8 indexed round);
    event VotedToEnd(address indexed charity);
    event EndedEarly(uint8 closedRounds);
    event Settled();

    error BadSetup();
    error NotCharity();
    error WrongPhase();
    error AlreadyPaid();
    error NotPaid();
    error BadList();
    error ProofRequired();
    error SameListAgain();
    error MissingFirstList(address charity);
    error TooEarly();
    error AlreadyVoted();
    error WithdrawalsPending();

    struct Setup {
        IERC7984ERC20Wrapper token;
        PayoutVault vault;
        address[] charities;
        uint8[] limits;
        uint64 unit;
        uint8 seats;
        uint8 rounds;
        uint32 roundLength;
        uint64 joinDeadline;
    }

    constructor(Setup memory s) {
        uint256 n = s.charities.length;
        uint256 cards = s.limits.length;
        if (n < MIN_CHARITIES || n > MAX_CHARITIES || cards == 0 || cards > MAX_CARDS) revert BadSetup();
        if (n * cards > MAX_LISTED_VALUES) revert BadSetup();
        if (s.unit == 0 || s.seats == 0 || s.seats > cards || s.rounds == 0 || s.roundLength == 0) revert BadSetup();
        if (s.joinDeadline <= block.timestamp || s.joinDeadline > block.timestamp + MAX_JOIN_TIME) revert BadSetup();
        if (s.roundLength > MAX_ROUND_LENGTH) revert BadSetup();

        address operator_ = s.vault.operator();
        address sponsor_ = s.vault.sponsor();
        if (operator_ == msg.sender) revert BadSetup();
        for (uint256 i; i < n; ++i) {
            address c = s.charities[i];
            if (c == address(0) || c == operator_ || c == sponsor_ || c == address(s.vault)) revert BadSetup();
            if (isCharity[c]) revert BadSetup();
            isCharity[c] = true;
        }

        uint256 limitSum;
        for (uint256 h; h < cards; ++h) {
            if (s.limits[h] == 0) revert BadSetup();
            limitSum += s.limits[h];
        }
        // The round total is added in 8 bits, so it must not be able to wrap.
        if (limitSum > type(uint8).max) revert BadSetup();

        uint256 maxUnits = uint256(s.seats) * n < limitSum ? uint256(s.seats) * n : limitSum;
        // The public withdrawal must cover the dearest possible round, so that it never has to change.
        if (address(s.vault.token()) != address(s.token)) revert BadSetup();
        if (s.vault.withdrawal() != maxUnits * s.unit || s.vault.rounds() != s.rounds) revert BadSetup();

        token = s.token;
        underlying = IERC20(s.token.underlying());
        vault = s.vault;
        operator = operator_;
        unit = s.unit;
        seats = s.seats;
        rounds = s.rounds;
        roundLength = s.roundLength;
        joinDeadline = s.joinDeadline;
        _charities = s.charities;
        _limits = s.limits;
    }

    // ---------------------------------------------------------------- joining

    /// @notice What every charity pays before the season, in underlying tokens. Equal for all, so it says little.
    function contribution() public view returns (uint256) {
        return uint256(seats) * unit * rounds * token.rate();
    }

    function join() external {
        if (!isCharity[msg.sender]) revert NotCharity();
        if (phase != Phase.Joining) revert WrongPhase();
        if (hasPaid[msg.sender]) revert AlreadyPaid();
        hasPaid[msg.sender] = true;
        emit Joined(msg.sender);
        underlying.safeTransferFrom(msg.sender, address(this), contribution());
    }

    /// @notice Takes the contribution back if the season did not open in time.
    function leave() external {
        if (phase != Phase.Joining) revert WrongPhase();
        if (block.timestamp <= joinDeadline) revert TooEarly();
        if (!hasPaid[msg.sender]) revert NotPaid();
        hasPaid[msg.sender] = false;
        emit Left(msg.sender);
        underlying.safeTransfer(msg.sender, contribution());
    }

    /// @notice Opens the season. Every charity must have paid and sent a first list: if only one list existed, the
    ///         payout operator could read it straight from the amounts.
    function open() external {
        if (phase != Phase.Joining) revert WrongPhase();
        uint256 n = _charities.length;
        for (uint256 i; i < n; ++i) {
            address c = _charities[i];
            if (!hasPaid[c]) revert NotPaid();
            if (lastListRound[c] == 0) revert MissingFirstList(c);
        }
        phase = Phase.Running;
        nextCloseAt = uint64(block.timestamp) + roundLength;
        emit Opened(nextCloseAt);

        vault.lock();
        uint256 pot = contribution() * n;
        underlying.forceApprove(address(token), pot);
        token.wrap(address(this), pot);
    }

    // ------------------------------------------------------------------ lists

    /// @notice Sends one encrypted yes/no for every card. If more than `seats` cards are ticked the list is ignored
    ///         and the last valid one stays. The charity can open one bit: accepted or not.
    /// @dev Values must be encrypted booleans. Encrypted integers could wrap round and cheat the seat check.
    function submit(externalEbool[] calldata ticks, bytes calldata proof) external {
        if (!isCharity[msg.sender]) revert NotCharity();
        if (phase == Phase.Finished) revert WrongPhase();
        if (!hasPaid[msg.sender]) revert NotPaid();
        uint256 cards = _limits.length;
        if (ticks.length != cards) revert BadList();
        // Without a proof the library accepts public "no" values, which would show the list.
        if (proof.length == 0) revert ProofRequired();
        // Sending the same ciphertext twice would show everybody that the list is the same. An app that keeps an old
        // payload is stopped here; it must encrypt again.
        bytes32 input = keccak256(abi.encode(ticks));
        if (_usedInput[msg.sender][input]) revert SameListAgain();
        _usedInput[msg.sender][input] = true;

        ebool[] memory fresh = new ebool[](cards);
        euint8[] memory ones = new euint8[](cards);
        for (uint256 h; h < cards; ++h) {
            fresh[h] = FHE.fromExternal(ticks[h], proof);
            ones[h] = FHE.asEuint8(fresh[h]);
        }
        ebool ok = FHE.le(FHE.sum(ones), seats);

        mapping(uint256 => ebool) storage stored = _ticks[msg.sender];
        for (uint256 h; h < cards; ++h) {
            ebool tick = FHE.select(ok, fresh[h], stored[h]);
            FHE.allowThis(tick);
            stored[h] = tick;
        }

        _accepted[msg.sender] = ok;
        FHE.allowThis(ok);
        FHE.allow(ok, msg.sender);

        uint8 round = closedRounds + 1;
        lastListRound[msg.sender] = round;
        emit ListReceived(msg.sender, round);
    }

    // ----------------------------------------------------------------- rounds

    /// @notice Settles every card in the same run and pays the vault one encrypted total. Anyone may call it.
    function closeRound() external {
        if (phase != Phase.Running) revert WrongPhase();
        if (block.timestamp < nextCloseAt) revert TooEarly();
        uint8 round = ++closedRounds;
        nextCloseAt = uint64(block.timestamp) + roundLength;
        if (round == rounds) phase = Phase.Finished;

        uint256 n = _charities.length;
        for (uint256 i; i < n; ++i) {
            if (lastListRound[_charities[i]] != round) emit ListReused(_charities[i], round);
        }

        uint256 cards = _limits.length;
        euint8[] memory pays = new euint8[](cards);
        euint8[] memory votes = new euint8[](n);
        for (uint256 h; h < cards; ++h) {
            for (uint256 i; i < n; ++i) {
                votes[i] = FHE.asEuint8(_ticks[_charities[i]][h]);
            }
            euint8 pay = FHE.min(FHE.sum(votes), _limits[h]);
            FHE.allowThis(pay);
            FHE.allow(pay, operator);
            _units[round][h] = pay;
            pays[h] = pay;
        }

        euint64 total = FHE.mul(FHE.asEuint64(FHE.sum(pays)), unit);
        FHE.allowTransient(total, address(token));
        emit RoundClosed(round);
        token.confidentialTransfer(address(vault), total);
    }

    // ------------------------------------------------------------- season end

    /// @notice Ends the season before its last round once every charity has voted, for example because the payout
    ///         operator disappeared. Rounds that are already closed are still paid to the operator.
    function voteToEnd() external {
        if (!isCharity[msg.sender]) revert NotCharity();
        if (phase != Phase.Running) revert WrongPhase();
        if (votedToEnd[msg.sender]) revert AlreadyVoted();
        votedToEnd[msg.sender] = true;
        emit VotedToEnd(msg.sender);
        if (++votesToEnd < _charities.length) return;
        phase = Phase.Finished;
        emit EndedEarly(closedRounds);
    }

    /// @notice Returns all money that is left after a season. Anyone may call it, so nothing can get stuck.
    /// @dev What is left here and what is left in the vault both depend on the lists, but their sum does not: it is
    ///      pot + float - withdrawals. So this part joins the vault's part encrypted, and only the sum is paid out.
    function settle() external {
        if (phase != Phase.Finished || settled) revert WrongPhase();
        if (vault.withdrawals() != closedRounds) revert WithdrawalsPending();
        settled = true;
        emit Settled();
        token.confidentialTransfer(address(vault), token.confidentialBalanceOf(address(this)));
        vault.refund(_charities, uint64(seats) * unit * rounds);
    }

    // ------------------------------------------------------------------ views

    function charities() external view returns (address[] memory) {
        return _charities;
    }

    function limits() external view returns (uint8[] memory) {
        return _limits;
    }

    /// @notice Encrypted answer to "was my last list within my seats?". Only that charity can open it.
    function acceptedOf(address charity) external view returns (ebool) {
        return _accepted[charity];
    }

    /// @notice Encrypted capped units of every card in a closed round. Only the payout operator can open them.
    function unitsOf(uint8 round) external view returns (euint8[] memory out) {
        uint256 cards = _limits.length;
        out = new euint8[](cards);
        for (uint256 h; h < cards; ++h) {
            out[h] = _units[round][h];
        }
    }
}
