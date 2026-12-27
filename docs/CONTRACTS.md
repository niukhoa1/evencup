# The contracts

Everything goes through [`Evencup`](../contracts/src/Evencup.sol) and [`PayoutVault`](../contracts/src/PayoutVault.sol). One pair of contracts is one season. There is no web API.

Public season on BNB Smart Chain testnet, chain ID 97:

| Contract | Address |
|---|---|
| `Evencup` | `0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19` |
| `PayoutVault` | `0x9b8047a9f4c975ff8477ed27e55aa57f126d5246` |
| Confidential token, not ours | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| Test dollars, not ours | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` |

## Read a season

You need `cast`, which comes with Foundry. No key, no wallet.

```sh
RPC=https://bsc-testnet-rpc.publicnode.com
SEASON=0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19
VAULT=0x9b8047a9f4c975ff8477ed27e55aa57f126d5246

cast call $SEASON "closedRounds()(uint8)" --rpc-url $RPC     # 3
cast call $SEASON "settled()(bool)" --rpc-url $RPC           # true
cast call $SEASON "charities()(address[])" --rpc-url $RPC    # three addresses
cast call $VAULT "withdrawal()(uint64)" --rpc-url $RPC       # 9600000000, which is 9,600 with six decimals
```

A call that the contract refuses comes back with the name of the error as four bytes:

```sh
cast call $VAULT "withdraw()" --rpc-url $RPC   # execution reverted, data: "0xde4168ba"
cast sig "WrongState()"                        # 0xde4168ba: this season is already paid out
```

`unitsOf(round)` and `acceptedOf(charity)` return handles, not values. To open one, its owner signs a request with the Zama SDK. [`opening.ts`](../measure/opening.ts) shows how, 16 values at a time.

## Run a season

This is the order that [`live.ts`](../measure/live.ts) follows. Amounts are those of the demo: 64 cards, three charities with 32 seats each, three rounds, one unit = 100.

| Step | Who | Call |
|---|---|---|
| 1 | anyone | Deploy `PayoutVault` with token, operator, sponsor, withdrawal and rounds |
| 2 | anyone, but not the operator | Deploy `Evencup` with the setup below |
| 3 | sponsor | `vault.setSeason(season)` |
| 4 | sponsor | Approve 28,800 test dollars, then `vault.payFloat()` |
| 5 | each charity | Approve 9,600 test dollars, then `season.join()` |
| 6 | each charity | Encrypt 64 booleans with the Zama SDK, then `season.submit(ticks, proof)` |
| 7 | anyone | `season.open()` |
| 8 | anyone, once a round is over | `season.closeRound()`, then `vault.withdraw()` |
| 9 | anyone | Hand in the key holders' signatures: `token.finalizeUnwrap(...)` |
| 10 | operator | Open `season.unitsOf(round)` and pay the families, outside the chain |
| 11 | each charity, in every later round | `season.submit(...)` with a freshly encrypted list |
| 12 | anyone, after the last withdrawal | `season.settle()`, then step 9 again for each refund |

Try it without spending anything: `npm run rehearse` in `measure` makes the same calls on a [local copy of the testnet](DEVELOPMENT.md#a-local-copy-of-the-testnet). Zama's key holders do not see that copy. So no private value is opened there, and the check of their signatures in step 9 is switched off.

### Setup rules

The constructor of `Evencup` refuses a season that breaks one of these, with `BadSetup`.

| Setting | Rule |
|---|---|
| `charities` | 3 to 10, all different; none may be the operator, the sponsor or the vault |
| `limits` | one for every card, 1 to 64 cards, each at least 1 unit, at most 255 units together |
| charities × cards | at most 320 |
| `seats` | 1 up to the number of cards, the same for every charity |
| `rounds`, `unit`, `roundLength` | above 0; a round is at most 60 days |
| `joinDeadline` | in the future, at most 90 days away |
| vault | same token and rounds; its `withdrawal` must be exactly `min(seats × charities, sum of limits) × unit` |

`PayoutVault` has its own checks, also with `BadSetup`: the operator and the sponsor must be two different addresses, neither of them zero, and the withdrawal and the number of rounds must be above 0.

## `Evencup`

| Function | Who | What it does | Refuses with |
|---|---|---|---|
| `join()` | a charity | Pays the whole contribution for the season | `NotCharity`, `WrongPhase`, `AlreadyPaid` |
| `leave()` | a charity that paid | Takes it back if the season has not opened by the deadline | `WrongPhase`, `TooEarly`, `NotPaid` |
| `submit(ticks, proof)` | a charity that paid | Sends a sealed list. Too many ticks: the last valid list stays, and nobody else can see that | `NotCharity`, `WrongPhase`, `NotPaid`, `BadList`, `ProofRequired`, `SameListAgain` |
| `open()` | anyone | Starts the season when all charities have paid and sent a list, and the sponsor has tied the vault to it and paid | `WrongPhase`, `NotPaid`, `MissingFirstList`; the vault answers `NotAllowed` if it is not tied to this season, and `WrongState` if its advance is missing |
| `closeRound()` | anyone | Adds, caps, grants the operator the amounts, sends the sealed total to the vault | `WrongPhase`, `TooEarly` |
| `voteToEnd()` | a charity | Ends the season early once every charity has voted | `NotCharity`, `WrongPhase`, `AlreadyVoted` |
| `settle()` | anyone | Pays out all that is left, once | `WrongPhase`, `WithdrawalsPending` |

Views: `contribution`, `charities`, `limits`, `acceptedOf`, `unitsOf`, `phase`, `closedRounds`, `nextCloseAt`, `lastListRound`, `isCharity`, `hasPaid`, `votedToEnd`, `votesToEnd`, `settled`, and the settings `token`, `underlying`, `vault`, `operator`, `unit`, `seats`, `rounds`, `roundLength`, `joinDeadline`.

Events: `Joined`, `Left`, `Opened`, `ListReceived`, `ListReused`, `RoundClosed`, `VotedToEnd`, `EndedEarly`, `Settled`. None of them carries an amount.

## `PayoutVault`

| Function | Who | What it does | Refuses with |
|---|---|---|---|
| `setSeason(season)` | sponsor | Ties the vault to one season, once | `NotAllowed`, `WrongState` |
| `payFloat()` | sponsor | Pays all withdrawals of the season in advance | `NotAllowed`, `WrongState` |
| `returnFloat()` | sponsor | Takes the advance back while the season has not opened | `NotAllowed`, `WrongState` |
| `withdraw()` | anyone | Asks for the constant amount for the operator, once for every closed round | `WrongState` |
| `lock()`, `refund(...)` | the season contract | Called by `open` and `settle` | `NotAllowed`, `WrongState` |

Views: `floatAmount`, `withdrawal`, `withdrawals`, `rounds`, `season`, `floatPaid`, `locked`, `refunded`, `token`, `underlying`, `operator`, `sponsor`.

Events: `FloatPaid`, `FloatReturned`, `Withdrawn`, `Refunded`. Their amounts follow from the public rules.

## `PracticeSeat`

A season is only open to its charities. In a practice season, [`PracticeSeat`](../contracts/src/PracticeSeat.sol) holds a charity's seat and passes on the sealed list of whoever calls it, so that anybody can send a real list with their own wallet. The last valid list of the round counts. It is for test money. In a real season every charity holds its seat itself, and this contract is not used. The practice season that [`practice.ts`](../measure/practice.ts) opens has a payout operator without a key, so nobody can open its amounts.

A practice season of twelve months opened on BNB Smart Chain testnet on 27 December 2026. [The send page](https://niukhoa1.github.io/evencup/send/) uses it. [A list sent from that page the same day](https://testnet.bscscan.com/tx/0x179f3cc143e3d83a891363e58c3cefd89a93408dd12a1b361dcb160b0e414792) went into a block, and its wallet opened the answer through Zama: accepted.

| Contract | Address |
|---|---|
| `Evencup` | [`0xd7d76e9855b5cc0682f39d022a52966bfd2cbb5b`](https://testnet.bscscan.com/address/0xd7d76e9855b5cc0682f39d022a52966bfd2cbb5b) |
| `PayoutVault` | [`0x4dd3a3f63fc8f94eeb44f085d693e830da5c9cfe`](https://testnet.bscscan.com/address/0x4dd3a3f63fc8f94eeb44f085d693e830da5c9cfe) |
| `PracticeSeat` of the clinic | [`0x2d27b261471a2d35ec301f757de579a60cb37fcd`](https://testnet.bscscan.com/address/0x2d27b261471a2d35ec301f757de579a60cb37fcd) |

| Function | Who | What it does | Refuses with |
|---|---|---|---|
| `sit(season)` | the keeper, set when it is deployed | Pays the contribution and joins a season, once | `NotAllowed`, `AlreadySeated` |
| `send(ticks, proof)` | anyone | Passes a list on to `submit`, and lets the sender alone open "was my list within the seats?" | `OtherOrder` if the sealed answers are not in the order in which they were encrypted, and everything that `submit` refuses |

Encrypt the list with the season as `contractAddress` and the seat as `userAddress`. All visitors share the seat, so without `OtherOrder` somebody could repeat one sealed answer of another visitor more often than there are seats, and read it from the answer about the seats. `test_nobodyCanQuestionTheListOfAnotherVisitor` tries that. The answer belongs to the wallet whose transaction brings the list first. A copy that overtakes it gets that one yes or no, never a tick.

Views: `answerOf(visitor)`, a handle that only this visitor can open, `season` and `keeper`. Event: `Passed`, with the visitor and the round.
