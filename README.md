# Evencup

<a href="https://niukhoa1.github.io/evencup/"><img src="docs/diagrams/hero.svg" width="100%" alt="Evencup. The family gets a fair amount. No charity is told who else helped. A clinic, a food bank and a refugee project each offer 100; the family's cup fills to its limit of 200."></a>

**Several charities top up the same family to a fair amount. None is told who else helped.**

[![test](https://github.com/niukhoa1/evencup/actions/workflows/test.yml/badge.svg)](https://github.com/niukhoa1/evencup/actions/workflows/test.yml)
[![Source verified on Sourcify](https://img.shields.io/badge/Sourcify-exact_match-1d1615)](https://repo.sourcify.dev/97/0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19)
[![MIT licence](https://img.shields.io/badge/licence-MIT-1d1615)](LICENSE)

**[Try to find out who helped](https://niukhoa1.github.io/evencup/#try)** · **[Send a sealed list](https://niukhoa1.github.io/evencup/send/)** · [See a whole season on the public testnet](#one-season-on-the-public-testnet) · [See who can open what](docs/CONFIDENTIALITY.md#who-can-open-what)

> Live on BNB Smart Chain testnet, with test money and invented families. 48 contract tests, 25 deliberate breakages all noticed, 39 public transactions, and source that anyone can verify.

## What is Evencup?

Evencup is for charities that help the same families. It is made of two smart contracts: small programs on a public blockchain that run by fixed rules. Each charity sends a list that is encrypted before it leaves its computer. The contracts add the lists without opening them, stop every family at a fair limit, and let one payout operator pay. The charities get one answer each: "your list was accepted".

It is for programme leads at charities that share clients but must not tell each other who those clients are. The families need no wallet, no app and no account. One season holds 3 to 10 charities, up to 64 families, and up to 320 pairs of a charity and a family.

## The problem

A family goes to a food bank, a clinic for people with HIV and a refugee project. All three want to help with 100 this month. Together they think 200 is fair.

To avoid paying 300, they can show each other their lists. Then the food bank knows that this family goes to the clinic. For the family, that can be the secret.

## What Evencup does about it

| | With a shared list | With Evencup |
|---|---|---|
| The family gets | 200 | 200 |
| The food bank learns | who else helps the family | that its own list was accepted |
| Each charity hands over | a list the others can read | a sealed list that the other charities and the operator cannot open |

The lists stay sealed from the charity's computer to the final sum. The encryption comes from the [Zama Protocol](https://docs.zama.org), and [one table shows who can open what](docs/CONFIDENTIALITY.md#who-can-open-what).

## How it works

![Five rows, from left to right: a family shows its numbered card to a charity, the charity seals its list, the contracts check, add and cap it, the operator opens the final amounts and pays 200. Outsiders see who sent a list and the same 9,600 every month.](docs/diagrams/user-flow.svg)
*One month, seen from every seat. Coral is what anyone can see.*

Before a season, each charity pays for its seats: the number of cards it may tick each month. In our demo that is 32 seats, and 9,600 test dollars from each charity for all three months. The families are paid from this money.

1. **Tick.** Families hold numbered cards. A charity ticks the cards it helps, and its own computer encrypts one yes or no for each of the 64 cards. It always sends all 64, so the length says nothing.
2. **Check.** The contract checks, still encrypted, that nobody ticked more cards than it has seats.
3. **Add and cap.** Each yes is worth 100. Once a month the contract adds the lists, still encrypted, and stops every card at its public limit. Three yes votes on a card with a limit of 200 pay 200, not 300.
4. **Pay.** The operator opens the capped amount of each card and pays the families in cash, with a slip.
5. **Say nothing.** A second contract, the vault, releases 9,600 test dollars every month, whether 0 or 64 families were helped. That is the most a month can cost: 3 charities × 32 cards × 100. The operator pays the families from it and holds the rest, so the real total stays private.

The last step matters more than it looks. If the exact total were public, a charity could add one card and watch the total. If it did not move, that family had already reached its limit through others.

## Try it

[![The test on the site: you are the clinic, twelve cups are covered, and for each family you say "Only us" or "Someone else too".](docs/images/can-you-tell.webp)](https://niukhoa1.github.io/evencup/#try)
*You play the clinic. You get your own list and the public record of a month, and say for twelve families whether somebody else helps too.*

Guessing gets about 6 of 12, and the page tells you when your score is just luck. The answers were drawn at random. Before the lists were encrypted we fixed a fingerprint of the answers, called a hash, and your browser checks it. [How the test was recorded](docs/EVIDENCE.md#the-test-on-the-site)

**Then ask the chain.** On [the live data page](https://niukhoa1.github.io/evencup/live/) your browser asks BNB Smart Chain testnet who may open each of the 192 sealed amounts of a finished season. The clinic, the food bank, the refugee project, the sponsor and the public may open none, and the payout operator may open all of them. One more button compares all 39 transactions of that season with the chain. It needs no wallet.

**Then send a list yourself.** On [the send page](https://niukhoa1.github.io/evencup/send/) you tick cards for the clinic, and your browser encrypts all 64 answers. The [season contract on BNB Smart Chain testnet](https://testnet.bscscan.com/address/0xd7d76e9855b5cc0682f39d022a52966bfd2cbb5b) checks the sealed list before anything is sent, and you need no wallet up to that point. With a wallet and a little test BNB you can send it and open your own answer ([an example](https://testnet.bscscan.com/tx/0xfd047c17292dfb5ab815e21744d92d7913369b51467f06c3059363542547ac7c)). Everybody can see that your wallet sent a list. Your ticks and their number stay sealed. The season is open to anybody, with example cards and test money.

## Architecture

![People on top: charities, sponsor, families, operator. In the middle, on BNB Smart Chain testnet: the Evencup contract, the PayoutVault contract and a confidential token. Below, the Zama Protocol: relayer, coprocessors and key holders.](docs/diagrams/system-architecture.svg)
*The whole system. We wrote the dark boxes. There is no backend and no database: the state is on the chain, the home page shows records, and the live data page reads the chain in your browser.*

1. The charity's computer encrypts the list. Zama checks its proof and signs that it is well formed.
2. The charity sends the sealed list to the `Evencup` contract.
3. Zama's coprocessors do the sums on values they cannot read.
4. One sealed total goes to the `PayoutVault` contract.
5. The vault has 9,600 turned back into ordinary test dollars for the operator, never the exact total.
6. The operator opens the capped amounts. Zama's key holders answer only if the access list on the chain allows it.

![Three sealed lists go through submit and closeRound. Three yes votes on card 41 are capped at two units. The operator opens 200 for card 41. The vault holds one sealed total and the public sees 9,600.](docs/diagrams/data-flow.svg)
*What happens to one yes. The value stays sealed until the operator opens the final amount.*

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the calls of one round, the phases of a season, how the code fits together, and why it is built this way.

## Key features

- **No answer about an overlap.** We run whole seasons that differ only in the other charities' lists. One charity sees the same events, withdrawals and readable values in both.
- **A limit that holds.** Three offers of 100 on a card with a limit of 200 pay 200, and nobody has to compare lists for it.
- **A seat check on lists nobody can read.** A charity cannot tick more cards than it has seats for. If it tries, its last valid list stays, and only that charity can find out.
- **A constant withdrawal.** The public amount never depends on who was helped.
- **No admin key in the season contracts.** `Evencup` and `PayoutVault` have no owner and no upgrade path, and they grant read access in two places only. A test checks every sealed value of a season.
- **A running season does not wait for one charity.** To start, every charity must pay and send a first list. After that anyone may close a round, withdraw and settle. If a list is missing, the last one counts again.

## One season on the public testnet

A season is a fixed number of rounds, meant to be one a month. On 26 December 2026 a season of three rounds ran on BNB Smart Chain testnet: 39 transactions for 0.0132 tBNB in fees. We played all five roles with our own wallets, invented the families, and set a round to five minutes, so that a whole season fits in one day.

| Round | Withdrawn, public | Opened by the operator | Charities that opened "accepted" | Charities with the right to open an amount |
|---|---|---|---|---|
| 1 | [9,600](https://testnet.bscscan.com/tx/0x75580be1a1f3c512d0268d2f51956c9d9583492ea3e6fac432ae7aaf16bd2afd) | 5,900 for 48 families | 3 of 3 | 0 of 3 |
| 2 | [9,600](https://testnet.bscscan.com/tx/0x6b6bfe4ec0af21ddacf0bb89f5c40f054cfb767391094dfe3eb0712603f3c6e7) | 5,100 for 46 families | 3 of 3 | 0 of 3 |
| 3 | [9,600](https://testnet.bscscan.com/tx/0x81f827ac804cf4e012d8f8b9b28cc2a98b70dfae74aef88158aca4bcd55fefed) | 5,800 for 48 families | 3 of 3 | 0 of 3 |

| Contract | Address | Source |
|---|---|---|
| Season, `Evencup` | [`0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19`](https://testnet.bscscan.com/address/0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19) | [Sourcify, exact match](https://repo.sourcify.dev/97/0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19) |
| Payout vault, `PayoutVault` | [`0x9b8047a9f4c975ff8477ed27e55aa57f126d5246`](https://testnet.bscscan.com/address/0x9b8047a9f4c975ff8477ed27e55aa57f126d5246) | [Sourcify, exact match](https://repo.sourcify.dev/97/0x9b8047a9f4c975ff8477ed27e55aa57f126d5246) |

The real total was different in every round. In public, every round looks the same. At the end the sponsor got its 28,800 back, and every test dollar that went in came out again.

You can check this without a key: `npm run check` compares the transactions, the deployed code, the payments, and who has the right to open each amount with the public chain. [docs/EVIDENCE.md](docs/EVIDENCE.md) has the full record and the gas costs.

## Technology

| Part | What we use | Why |
|---|---|---|
| Encryption | [Zama Protocol](https://docs.zama.org), fully homomorphic encryption | The contract must add, compare and cap values that nobody may read |
| Chain | BNB Smart Chain testnet | The rules are public, and no charity has to run the server |
| Contracts | Solidity 0.8.27, OpenZeppelin Confidential Contracts (ERC-7984) | A ready-made wrapper that turns ordinary tokens into sealed balances and back |
| Contract tests | Foundry with Zama's local mock | Whole seasons in seconds, and fuzzing |
| Scripts | TypeScript on Node.js 24, viem, Zama SDK | Real encryption against a local copy of the testnet, then the testnet itself |
| Site | React, Vite, prerendered, on GitHub Pages | Static files. No server to trust, no trackers, no cookies |

There is no AI in this project.

## Getting started

You need [Git](https://git-scm.com), [Node.js 24.2 or newer](https://nodejs.org) and, for the contracts, [Foundry](https://getfoundry.sh). There is no configuration file to fill in and no key to create.

```sh
git clone https://github.com/niukhoa1/evencup
cd evencup
git submodule update --init
```

**Test the contracts**

```sh
cd contracts
npm ci --legacy-peer-deps --ignore-scripts
FOUNDRY_PROFILE=dev forge test
```

In PowerShell, write the last line as `$env:FOUNDRY_PROFILE = "dev"; forge test`.

**Run the site**

```sh
cd web
npm ci
npm run dev
```

**Check the public season against the chain**

```sh
cd contracts
npm ci --legacy-peer-deps --ignore-scripts
forge build
cd ../measure
npm ci
npm run check
```

Each block starts in the `evencup` folder. For builds, browser tests, the local copy of the testnet and the deliberate breakages, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Project structure

```text
contracts/
  src/          Evencup.sol (lists, limits, rounds), PayoutVault.sol (the constant withdrawal), PracticeSeat.sol (a seat to try)
  test/         48 tests; WhatACharitySees.t.sol holds the main promise
  breakages/    breaks the contracts in 25 ways and checks that a test notices each one
measure/        runs and records seasons on a local fork and on the public testnet
web/            the site: the test "Can you tell who helped?", the live data page and the send page
docs/           architecture, contracts, confidentiality, evidence, development
  diagrams/     every diagram, drawn by draw.mjs
```

## Calling the contracts

There is no web API. Everything goes through two contracts, and most views can be read by anyone:

```sh
cast call 0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19 "closedRounds()(uint8)" \
  --rpc-url https://bsc-testnet-rpc.publicnode.com
# 3
```

[docs/CONTRACTS.md](docs/CONTRACTS.md) lists every function, who may call it, what it refuses, and how to run a season step by step.

## Security and reliability

- **Read access** is granted in `submit` (a charity reads its own accepted bit) and `closeRound` (the operator reads the capped amounts). In these two contracts nothing else grants access to a private value. The practice seat passes the accepted bit on to the visitor who sent the list.
- **Lists** need a valid proof for the sending charity, must cover the whole roster, and cannot be sent twice as the same ciphertext.
- **Money**: the charities pay for the help. A sponsor only lends a season's withdrawals in advance, so a withdrawal never fails because few families were helped. The sponsor gets the whole loan back when the season is settled.
- **Tests that can fail**: 48 contract tests, and 25 deliberate breakages that are all noticed. The contract tests check the logic and the access rights on Zama's local mock. The real encryption ran on a local copy of the testnet and on the public testnet itself.
- **Nobody has to be waited for**: anyone may close a round, withdraw and settle, and a missing list is replaced by the last one.

[docs/CONFIDENTIALITY.md](docs/CONFIDENTIALITY.md) explains what stays encrypted, who can open it, and why.

## Path to mainnet

- **Done:** contracts and tests, the public test on the site, a full season on the public testnet, verified source, a page that reads the live access rights from the chain, and a page that seals a list in the browser and sends it.
- **Ready for mainnet settings:** the contracts pick Zama's addresses by chain ID, and the version we use already includes BNB Smart Chain mainnet. Token, limits, seats and length of a round are settings of each season.
- **Next:** private payout checks for the charities, a pilot with charities, a security audit, and then mainnet.

## Contributing

Issues and pull requests are welcome, most of all a way to find out who helped. Please run the tests of the folder you change. If you change a contract, add a test that fails without your change, and follow [the steps after a contract change](docs/DEVELOPMENT.md#after-you-change-a-contract). [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) has all commands. Never put data about real people into an issue or a test.

## Licence and credits

[MIT](LICENSE). Built for the BNB Privacy Hackathon with the [Zama Protocol](https://docs.zama.org), [OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts) and [Foundry](https://getfoundry.sh). The fonts Onest and Spline Sans Mono are under the SIL Open Font License. Systems that work on the same problem are listed in [related work](docs/CONFIDENTIALITY.md#related-work).
