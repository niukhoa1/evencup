// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, externalEbool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Evencup} from "./Evencup.sol";

/// @title A charity's seat in a practice season that anybody may use
/// @notice A season is only open to its charities. In a practice season this contract is the charity, and passes on
///         the sealed list of whoever calls it, so that everybody can try the real thing. The last list counts.
/// @dev For test money only. In a real season every charity holds its seat with its own wallet.
contract PracticeSeat is ZamaMultiChainConfig {
    using SafeERC20 for IERC20;

    /// @notice Chooses the season, once. Has no other right.
    address public immutable keeper;
    Evencup public season;

    /// @dev Whether a visitor's own last list was accepted.
    mapping(address visitor => ebool) private _answers;

    event Passed(address indexed visitor, uint8 indexed round);

    error NotAllowed();
    error AlreadySeated();
    error OtherOrder();

    constructor(address keeper_) {
        keeper = keeper_;
    }

    /// @notice Joins a season. The contribution must already be here.
    function sit(Evencup season_) external {
        if (msg.sender != keeper) revert NotAllowed();
        if (address(season) != address(0)) revert AlreadySeated();
        season = season_;
        season_.underlying().forceApprove(address(season_), season_.contribution());
        season_.join();
    }

    /// @notice Passes on a list that was encrypted for the season contract, with this seat as its sender.
    /// @dev Every visitor sends as this seat, so a proof is valid for all of them. Without the first check somebody could
    ///      repeat one sealed answer of another visitor 33 times and read it from "was it within the seats?". With it,
    ///      only a whole list can be sent again, and the season refuses that. The answer belongs to the wallet whose
    ///      transaction brings the list first: a copy that overtakes it gets this one yes or no, but never a tick.
    function send(externalEbool[] calldata ticks, bytes calldata proof) external {
        for (uint256 h; h < ticks.length; ++h) {
            // A sealed value carries its position in the list that was encrypted, in byte 21.
            if (uint8(uint256(externalEbool.unwrap(ticks[h])) >> 80) != h) revert OtherOrder();
        }
        season.submit(ticks, proof);
        // The season lets this seat read the answer. The seat gives it to the visitor who sent the list, nobody else.
        ebool answer = season.acceptedOf(address(this));
        _answers[msg.sender] = answer;
        FHE.allow(answer, msg.sender);
        emit Passed(msg.sender, season.lastListRound(address(this)));
    }

    /// @notice Encrypted answer to "was my last list within the seats?". Only that visitor can open it.
    function answerOf(address visitor) external view returns (ebool) {
        return _answers[visitor];
    }
}
