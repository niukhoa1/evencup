# Confidentiality design

What stays encrypted, who can open it, and why it is built this way. For how it works, start with the [README](../README.md#how-it-works).

- [What stays encrypted](#what-stays-encrypted)
- [Who can open what](#who-can-open-what)
- [Four choices that keep the secret](#four-choices-that-keep-the-secret)
- [A season keeps going](#a-season-keeps-going)
- [Why encryption on a chain fits here](#why-encryption-on-a-chain-fits-here)
- [Related work](#related-work)

## What stays encrypted

| Value | From when | Until when |
|---|---|---|
| Every yes and no in a list | before it leaves the charity's computer | always |
| The sum of yes votes for one card, before the limit | from the first sum | always |
| Whether a list was accepted | when it is checked | only that charity opens its own answer |
| The amount of one card | when it is computed | the payout operator opens it to pay |
| The real total of a month | when it is computed | never public; only the operator, who pays the amounts, can add them up |

## Who can open what

| Party | Can open | Stays sealed for it |
|---|---|---|
| A charity | whether its own list was accepted | other lists, votes, amounts, totals |
| Payout operator | the capped amount of every card, so that it can pay | every list, who gave, and how much was offered above the limit |
| Family | nothing on chain is needed; it gets cash and a slip | - |
| Sponsor of the advance | the public record | everything encrypted |
| Everyone | cards, limits, seats, contributions, who sent a list and when, the constant withdrawal | everything encrypted |

Decryption itself is done by Zama's key holders. Each has only a share of the key. Enough of them must act together to open a value, and they do it when the access list on the chain allows it. The money moves in a confidential ERC-7984 token, whose owner can appoint an observer for token amounts. Lists and amounts per card never go through the token.

`Evencup` and `PayoutVault` have no owner, no upgrade path and no function that grants access later. Private values can be opened through two grants only, in `submit` and `closeRound`. Withdrawals and refunds make their own amounts public, and those are constants that follow from the public rules. [`test_completeListOfReadRights`](../contracts/test/Evencup.t.sol) walks through every ciphertext of a whole season, settlement included, and checks who can open it.

## Four choices that keep the secret

**The list always has the same length.** A charity sends one encrypted yes or no for every card, so the size of a list says nothing.

**A refused list is refused in silence.** If a charity ticks more cards than it has seats, the contract keeps its last valid list. The check runs on sealed values, the transaction looks the same in both cases, and only that charity can open the answer.

**The withdrawal is constant.** Every month the vault releases the most a month can cost: 9,600 in the demo. With an exact total, a charity could add one card and see whether the total moves. A test publishes the exact total on purpose and shows that leak: `test_control_exactTotalsWouldGiveItAway`. A sponsor lends the withdrawals of a season in advance, 28,800 in the demo, and gets all of it back when the season is settled.

**One operator pays for all.** If each charity paid its own part, it would learn that others paid the rest. So one operator pays the whole amount, and it sees amounts, never lists.

## A season keeps going

- Anyone may call `closeRound`, `withdraw` and `settle`, so no single charity can stop a running season.
- If a charity sends no new list, its last one counts again.
- After the season opens, nothing more is needed from the sponsor.
- If every charity votes for it, a season ends early and the unused money goes back.
- Before a season opens, charities take their money back after the join deadline, and the sponsor at any time.

## Why encryption on a chain fits here

- Families do nothing extra. They hold a card and get cash.
- Charities are online at different times. Each sends its list when it wants.
- The seat limit is checked on lists that nobody may read.
- The limit and the payment happen in one place, under rules that everybody can read and no charity can change.

## Related work

The systems we found answer the organisation that asks. Evencup gives no charity an answer.

| Work | What it does |
|---|---|
| [WFP Building Blocks](https://innovation.wfp.org/project/building-blocks) | Coordinates aid at large scale; member agencies can see what aid was provided |
| [Coala Pay](https://partners.circle.com/partner/coala-pay) | By its own description, lets one agency ask privately whether a household already receives aid from another |
| [xDup](https://arxiv.org/abs/2604.08019) | Finds duplicate registrations privately and reveals the matches |
| [Octopus](https://arxiv.org/abs/2007.02234) | Privately compares a borrower's loans across lenders with a limit; the asking lender gets the answer |
