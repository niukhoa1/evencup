# Evencup

**Several charities top up the same family to a fair amount. None is told who else helped.**

Try it: **[Can you tell who helped?](https://niukhoa1.github.io/evencup/#try)**

> Testnet prototype with invented families. No charity has tested it, and it must not be used for real people.

A food bank, an HIV support charity and a refugee project may all help the same family. They want the family to get a fair amount, not three times the amount. Today that usually means showing each other who has already been helped. For the family, being a client of one of them can be the secret.

Evencup applies the limit without telling any charity that there was an overlap.

## How it works

1. Every charity sends one **encrypted yes or no for every card** on a shared roster of 64 numbered cards.
2. The contract checks, still encrypted, that a charity ticked no more cards than it has seats for. The charity can open one bit: accepted or not.
3. Once per round the contract adds the lists and caps every card at its public limit: `pay = min(yes votes, limit)`.
4. It sends **one encrypted total** to a payout vault. A neutral payout operator opens the capped amount of each card and pays the families.
5. The vault can only withdraw **the same public amount every round**. Cashing out a confidential token publishes the amount, and an exact total would give the overlap away.
6. After the season everything that is left is returned in public, constant amounts. What is left in each of the two contracts depends on the lists, but their sum does not. So the two parts are joined while still encrypted, and only the sum is paid out.

Built with the [Zama Protocol](https://docs.zama.org) (fully homomorphic encryption) for BNB Smart Chain testnet.

## Can you tell who helped?

[`web`](web) is the project's site. Its main part is a test of the promise: you are the clinic, you get your own list and the public record of a month, and for twelve of your families you say whether somebody else helps too.

- The three months were recorded with the real contracts and real encrypted lists on a local copy of BSC testnet. The families are invented.
- A random draw set the answers of all three months, and the recorder hashed them, before the first list was encrypted ([`record.ts`](measure/record.ts)). That order is our statement; the hash cannot prove it. The page shows a salted hash of the answers first, loads the answers only after you have answered, and checks the hash in your browser.
- Guessing gives about 6 of 12. Between 3 and 9 is what guessing gives about 96% of the time, and the page says so.
- The answers are a public file of the site, so that it works without a server. Anyone can read them there. The hash only shows that they were fixed before you chose.
- A fair coin per family decides whether somebody else helps too, so the number differs from month to month. That is a setting of this test, not a real month.
- Sealed values cannot be opened on a local copy. The words "accepted" and the amounts shown after opening are worked out from the invented lists.

```sh
cd web
npm ci
npm run dev      # needs Node.js 24
```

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

There is no owner, no upgrade path and no function that grants access later. Private values can be opened through two grants only, in `submit` and `closeRound`. Withdrawals and refunds make their own amounts public, and those are constants that follow from the public rules. A test walks through every ciphertext of a whole season, settlement included, and checks who can open it.

## What it does not hide

- Two charities can always compare their own lists outside the system.
- The payout operator is trusted. Where it pays two units or more, it sees that at least two charities helped. Together with one charity it can work out more. If only one charity changes its list in a round, the operator can link the changed amounts to that charity.
- A family that shows its slip can tell a charity whether others helped. Above one unit, more than one did. One unit on a card with a higher limit tells a charity that ticked it that nobody else did.
- A family can be seen collecting money. Cards should go to every household in an area, not only to those being helped.
- The desk that hands out cards knows who holds which one. "One family, one card" is assumed, not solved.
- **The operator's surplus.** The operator receives the constant amount but pays families only what the lists add up to. It must never return or report the exact difference in public, because that gives the total away. How charities audit this surplus has to be agreed off chain; this prototype does not solve it.
- If a charity sends no new list in a round, the last one is used again and everybody can see that.

## The price of a constant withdrawal

The withdrawal must cover the dearest possible round, and it must succeed even if nobody was helped. A sponsor therefore pays a float worth a whole season in advance: 28,800 for three rounds of at most 9,600. The sponsor gets all of it back when the season is settled. The price is the use of that money for a season, plus the surplus that the operator holds. After a full season the contracts return nothing to the charities: their contributions were withdrawn for the rounds that ran.

## If someone disappears

- **A charity:** its last list is used again. Rounds still close and the season still settles, because anyone may call `closeRound`, `withdraw` and `settle`.
- **The sponsor:** nothing more is needed from it after the season opens.
- **The operator:** if every charity votes, the season ends early and the unused money goes back. Rounds that are already closed are still paid to the operator's address, so the charities should vote before the next close.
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

## Run the tests

You need [Foundry](https://getfoundry.sh) and Node.js.

```sh
git submodule update --init
cd contracts
npm ci --legacy-peer-deps --ignore-scripts
FOUNDRY_PROFILE=dev forge test
```

The `dev` profile skips the optimiser and compiles faster. Plain `forge test` runs the same tests on the optimised build.

The main test is [`WhatACharitySees.t.sol`](contracts/test/WhatACharitySees.t.sol). It runs whole seasons that differ only in the other charities' lists, then compares every event (except the bytes of the input proofs, where the mock keeps the values in clear), every withdrawal and the clear value of everything that one charity or the public may open. In a control run each exact total is published, and the same comparison notices it.

These tests use Zama's local mock, which keeps clear values. They check the logic and the access rights, not the encryption itself.

### Do the tests notice a broken contract?

[`contracts/breakages`](contracts/breakages) breaks a copy of the contracts in 25 ways, one at a time: publishing the total, dropping the limit, refunding more than is left and so on. For each one a named test has to fail, after passing on the unbroken contracts. The last result is in [`results.json`](contracts/breakages/results.json).

```sh
node breakages/run.mjs   # in the contracts folder, some minutes; needs Node.js 24.2 or newer
```

### Site

```sh
cd web
npm test         # game rules, and the test count, gas table and recorded data against contracts and measurements
npm run build
npm run e2e      # accessibility, keyboard, four screen sizes, no outside requests
```

## Measured on a fork of BSC testnet

[`measure/season.ts`](measure/season.ts) runs one round on a local copy of BSC testnet, with Zama's deployed contracts and real input proofs signed by the testnet relayer. Nothing is sent to the public chain.

Measured on 25 December 2026 ([`results.json`](measure/results.json)). BNB Smart Chain allows at most 16,777,216 gas in one transaction.

| Step, 64 cards | Gas when nobody else helps | Gas when all three help the same 16 families |
|---|---|---|
| Send one list (first of three) | 10,798,261 | 10,798,273 |
| Close the round | 11,808,699 | 11,808,699 |
| Withdraw | 453,956 | 453,956 |
| Settle and refund, season ended after one round | 1,814,546 | 1,814,546 |

- Between the two runs a list differs by at most 108 gas. That is about 0.001% and comes from the random bytes of a ciphertext: a zero byte costs less.
- Both runs emit the same events in the same order.
- The largest season the contract accepts with 64 cards has five charities. Closing it takes 14,743,433 gas.
- Encrypting a list took 8 to 28 seconds on a busy desktop computer.
- Private values cannot be opened on a fork, because Zama's key holders do not see it. That part still has to be shown on the public testnet.

To repeat it, build the contracts first, then run this in `measure`:

```sh
npm ci
npm run fork     # in one terminal
npm run season   # in another; needs Node.js 24
```

`npm run record` in the same folder records the three months for the site. Every run draws new families and answers. Afterwards, `npm run data` in `web` updates the page.

## Licence

MIT
