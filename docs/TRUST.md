# Trust and limits

Who can see what, what still leaks, and when Evencup is the wrong tool. For how it works, start with the [README](../README.md#how-it-works).

## Who can open what

| Party | Can open | Cannot open |
|---|---|---|
| A charity | its own accepted bit | other lists, votes, amounts, totals |
| Payout operator | capped units of every card | who gave, or how much was offered above the limit |
| Family | nothing on chain; the operator hands over a slip | - |
| Sponsor of the float | nothing; its address cannot be a charity or the operator | everything encrypted |
| Everyone | cards, limits, seats, contributions, who sent a list and when, the constant withdrawal | everything encrypted |
| Zama's key holders, enough of them together | everything | - |
| Owner of the confidential token | could add an observer that reads token amounts, including round totals | lists and amounts per card |
| Whoever can upgrade the token or Zama's contracts | nothing today, but new code could change who may read values and how money moves | - |

On the testnet the token and Zama's access list have the same owner.

Our contracts have no owner, no upgrade path and no function that grants access later. Private values can be opened through two grants only, in `submit` and `closeRound`. Withdrawals and refunds make their own amounts public, and those are constants that follow from the public rules. A test walks through every ciphertext of a whole season, settlement included, and checks who can open it.

## What it does not hide

- Two charities can always compare their own lists outside the system.
- The payout operator is trusted. Where it pays two units or more, it sees that at least two charities helped. Together with one charity it can work out more. If only one charity changes its list in a round, the operator can link the changed amounts to that charity.
- A family that shows its slip can tell a charity whether others helped. Above one unit, more than one did. One unit on a card with a higher limit tells a charity that ticked it that nobody else did.
- A family can be seen collecting money. Cards should go to every household in an area, not only to those being helped.
- The desk that hands out cards knows who holds which one. "One family, one card" is assumed, not solved.
- **The operator's surplus.** The operator receives the constant amount but pays families only what the lists add up to. It must never return or report the exact difference in public, because that gives the total away. How charities audit this surplus has to be agreed off chain; this prototype does not solve it.
- If a charity sends no new list in a round, the last one is used again and everybody can see that.

## The price of a constant withdrawal

The withdrawal must cover the dearest possible round, and it must succeed even if nobody was helped. A sponsor therefore pays a float worth a whole season in advance: 28,800 for three rounds of at most 9,600. The sponsor gets all of it back when the season is settled. The price is the use of that money for a season, plus the surplus that the operator holds. After a full season of this demo the contracts return nothing to the charities, because the three withdrawals used up their contributions. If a season ends early, or if its limits add up to less than the paid seats, the charities share the rest equally.

## If someone disappears

- **A charity:** its last list is used again. Rounds still close and the season still settles, because anyone may call `closeRound`, `withdraw` and `settle`.
- **The sponsor:** nothing more is needed from it after the season opens.
- **The operator:** if every charity votes, the season ends early and the unused money goes back. Rounds that are already closed are still paid to the operator's address, so the charities should vote before the next close.
- **Zama's network:** once the season opens, all money sits in the confidential token. Every payment and refund then needs signatures from Zama's key holders. If they stop, the money is stuck until they come back. Our contracts have no other way out.
- **Before the season opens:** charities take their money back after the join deadline, and the sponsor at any time.

## When you should not use this

- If all charities can be online at the same time and trust one operator to apply the limit, adding masked numbers is simpler.
- If every family has a phone and will act each month, blind-signed coupons need fewer trusted parties.

Encryption on chain earns its place when families should not have to do anything, charities are online at different times, the seat limit must be checked on lists nobody can read, and the limit and the payment should happen in one place.

## Related work

The systems we found answer the organisation that asks. Evencup gives no charity an answer.

| Work | What it does |
|---|---|
| [WFP Building Blocks](https://innovation.wfp.org/project/building-blocks) | Coordinates aid at large scale; member agencies can see what aid was provided |
| [Coala Pay](https://partners.circle.com/partner/coala-pay) | By its own description, lets one agency ask privately whether a household already receives aid from another |
| [xDup](https://arxiv.org/abs/2604.08019) | Finds duplicate registrations privately and reveals the matches |
| [Octopus](https://arxiv.org/abs/2007.02234) | Privately compares a borrower's loans across lenders with a limit; the asking lender gets the answer |
