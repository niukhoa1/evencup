# Architecture

How Evencup is put together, and why. For the short version, read the [README](../README.md#how-it-works).

- [The parts](#the-parts)
- [What happens to one yes](#what-happens-to-one-yes)
- [One round, call by call](#one-round-call-by-call)
- [The life of a season](#the-life-of-a-season)
- [How the code fits together](#how-the-code-fits-together)
- [Decisions](#decisions)

In all diagrams, dark boxes are our code, dashed boxes are other people's systems, thick black arrows carry sealed values, and red arrows carry what anyone can see. "Sealed" means encrypted.

## The parts

![System overview: people, two contracts and a token on BNB Smart Chain testnet, and three parts of the Zama Protocol](diagrams/system-architecture.svg)
*Everything that takes part in a season.*

| Part | What it does | Whose |
|---|---|---|
| [`Evencup.sol`](../contracts/src/Evencup.sol) | Takes each charity's contribution for the season, keeps its last valid list, checks seats, adds and caps, runs the season | ours |
| [`PayoutVault.sol`](../contracts/src/PayoutVault.sol) | Holds the sealed totals and the sponsor's advance; releases one constant amount for every closed round, and the refunds at the end | ours |
| Confidential token | An ERC-7984 wrapper round test dollars. Balances and transfers are sealed; turning them back into ordinary dollars makes the amount public | not ours |
| Relayer | Takes in the encrypted list with a zero-knowledge proof, has it checked, and returns the signatures that the contract asks for | Zama |
| Coprocessors | Do the encrypted sums that the contracts ask for | Zama |
| Key holders | Hold the decryption key in shares. They open a value for somebody only if the access list on the chain allows it | Zama |

The two contracts are separate on purpose. Before the season opens, each can only give back what was paid into it. After that, `Evencup` keeps the lists and sends its money only to the vault, sealed. `PayoutVault` never sees a list. It pays one constant public amount for every closed round, and at the end the refunds. All these amounts follow from the public rules.

There is no server and no database of ours. A charity's computer talks to the relayer and to the chain. The site is a set of static files that shows recorded seasons. It has no wallet button and sends nothing to a chain.

## What happens to one yes

![Data flow: sealed lists, submit, closeRound, and the two ways out](diagrams/data-flow.svg)
*Three charities tick card 41. The value is opened once, after the cap.*

| Stage | Type | Who can open it |
|---|---|---|
| A tick in a list | `ebool` | nobody |
| "Was my list within my seats?" | `ebool` | that charity |
| Yes votes for one card | `euint8` | nobody |
| Capped units of one card | `euint8` | the payout operator |
| Total of a round | `euint64` | nobody; it exists only as a sealed transfer and balance |
| The withdrawal | public number | everybody, and it is constant |

"Nobody" means that our contracts give the right to no person. Enough of Zama's key holders together could open everything, and the owner of the confidential token could add an observer for token amounts. See [who can open what](TRUST.md#who-can-open-what).

## One round, call by call

![Sequence of one round between a charity, anyone, the two contracts, the token, Zama and the operator](diagrams/sequence-diagram.svg)
*Anyone may make the calls that move the money, so no single person can stop a round.*

- `submit` compares the number of ticks with the seats while both the list and the answer are sealed. `FHE.select` then keeps either the new list or the last valid one. The transaction looks the same in both cases.
- `closeRound` handles all cards in one transaction. Every round makes the same calls in the same order, whatever the lists say.
- The sealed total moves with `confidentialTransfer` of the token. The diagram leaves the token out at this step.
- `withdraw` only asks for the payment. The money arrives when somebody hands in the key holders' signatures for the public amount.

## The life of a season

![State diagram: Joining, Running, Finished, and the two ways in which money goes back](diagrams/season-states.svg)
*The three phases in the contract, and the way out of each.*

A season opens only when every charity has paid **and** has sent a first list. If only one list existed, the operator could read it straight from the amounts.

`settle` first moves what is left in `Evencup` into the vault, still sealed. What is left in each contract depends on the lists, but the sum does not. So only the sum is paid out, in public amounts that follow from the rules.

## How the code fits together

![Component diagram: contracts, measure and web, GitHub Actions, GitHub Pages and the public testnet](diagrams/component-architecture.svg)
*Three folders, one direction: contracts, then records, then the page.*

- **`contracts`** compiles to the files that `measure` deploys.
- **`measure`** writes three records: `results.json` (gas), `recorded-season.json` (three months for the site) and `live-season.json` (the public season).
- **`web`** copies named fields out of the two season records with `scripts/data.ts`, and the breakage results and some test code out of `contracts`. A new field in a record is not published until somebody adds it to that list. The test count and the gas table are written in `content/evidence.ts`, and a test compares them with the contracts and the records.
- **GitHub Actions** runs all tests on every push to `main` and on every pull request. It does not deploy. The built site is pushed to the `gh-pages` branch by hand after the tests pass.

There is no separate deployment diagram, because there is nothing more to it: static files on GitHub Pages and two contracts on a testnet.

## Decisions

| We chose | Instead of | Because | The price |
|---|---|---|---|
| A constant withdrawal | withdrawing the exact total | With exact totals, a charity can add one card and see whether the total moves | A sponsor lends 28,800 for a season, and the operator holds a surplus |
| Encrypted booleans | encrypted numbers | A number could wrap round and cheat the seat check | Every card costs a ciphertext, so a list has at most 64 cards |
| Reusing the last list when one is missing | waiting for every charity | One absent charity must not stop the others | Everybody can see that no new list came |
| One operator opens amounts | each charity pays its part | A charity that pays a part would learn that others paid the rest | The operator must be trusted |
| No owner, no upgrades | an admin key | An admin could give itself read access later | A mistake can only be fixed with a new season |
| All cards in one `closeRound` | one call for each card | A half-closed round would show progress and could be left unfinished | At most 320 charity-card pairs, to stay under the chain's gas limit |
| A static site with records | a page that reads the chain | It works without a wallet and sends no visitor's address to a node | The page shows a finished season, not live data |
