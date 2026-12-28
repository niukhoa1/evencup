# Development

Commands for every folder. Each block starts in the `evencup` folder.

You need Git, [Node.js 24.2 or newer](https://nodejs.org) and [Foundry](https://getfoundry.sh); the tests on GitHub use Foundry 1.5.1. There is no configuration file to fill in and no key to create. One setting is optional: `BSC_TESTNET_RPC`, the address of another BSC testnet node for `npm run check`. On Windows, use Git Bash or change `VAR=value command` to `$env:VAR = "value"; command` in PowerShell.

```sh
git clone https://github.com/niukhoa1/evencup
cd evencup
git submodule update --init
```

## Contracts

```sh
cd contracts
npm ci --legacy-peer-deps --ignore-scripts
FOUNDRY_PROFILE=dev forge test                                   # all 48 tests, unoptimised build
FOUNDRY_PROFILE=dev forge test --match-contract WhatACharitySees # only the main promise
forge build                                                      # the optimised build that the scripts deploy
```

`--legacy-peer-deps` is needed because OpenZeppelin's confidential contracts 0.5.3 ask for `@fhevm/solidity` 0.11.1, and we use 0.14.9. The `dev` profile skips the optimiser and compiles faster. Plain `forge test` runs the same tests on the optimised build.

**Break them on purpose.** This copies the contracts, breaks the copy in 25 ways, one at a time, and checks that a named test fails each time. It takes some minutes and writes `breakages/results.json`.

```sh
cd contracts
node breakages/run.mjs
```

### After you change a contract

A change to a contract or a contract test makes other checks fail until you do this:

1. In `contracts`, run `node breakages/run.mjs`. If you changed a line that `breakages/breakages.json` quotes, update it there first.
2. If the number of tests changed, update `testCount` in `web/src/content/evidence.ts` and the number in this file, in `README.md` and in `docs/diagrams/draw.mjs`. Then run `node docs/diagrams/draw.mjs` in the `evencup` folder.
3. If you added a function, an error or an event, describe it in [CONTRACTS.md](CONTRACTS.md).
4. In `web`, run `npm run data` and `npm test`. In the `evencup` folder, run `node docs/check.mjs`.

`npm run check` then says that the public contracts do not match your code. That is right: they were deployed from the code before your change.

## Scripts

Build the contracts first (`forge build`).

```sh
cd measure
npm ci
npm test         # the key file reader and the splitting of requests to Zama
npm run check    # compares live-season.json with the public chain; reads only
```

### A local copy of the testnet

`anvil`, which comes with Foundry, makes a local copy of BSC testnet. Nothing is sent to the public chain. The lists are really encrypted, with proofs signed by Zama's testnet relayer, so you need a connection.

```sh
cd measure
npm run fork       # leave this running in its own terminal
```

Then, in a second terminal:

| Command, in `measure` | What it does | Writes |
|---|---|---|
| `npm run season` | Measures gas with and without an overlap | `results.json` |
| `npm run record` | Records three new months for the site. New families, new answers | `recorded-season.json` |
| `npm run practice -- --rehearse` | Opens a practice season, in which anybody may send a list from the site | `web/.env.rehearsal`, not in Git |
| `npm run rehearse` | Plays the public season with test accounts, without opening private values | `rehearsal-season.json` and `rehearsal-state.json`, not in Git |

A rehearsal that was stopped goes on where it was, as long as the same local copy is running. To play a new one, delete `measure/rehearsal-state.json` first.

Private values cannot be opened on a local copy, because Zama's key holders do not see it.

`npm run live -- --wallet 0x...` plays a season on the public testnet. It spends test BNB from an encrypted Foundry key file named `evencup-testnet`, asks for its password and for a "yes", and can be stopped and started again without paying twice. To start, the wallet must hold 0.036 test BNB at the usual gas price; our season used 0.0132. Use a wallet that holds only test money, and make its key file with `cast wallet import evencup-testnet --interactive`. At the end the script replaces `live-season.json`, the record of our season, so work on a branch. You do not need any of this to check our season.

## Site

```sh
cd web
npm ci
npm run dev        # a local server that reloads
npm test           # the rules of the test, and every figure against contracts and records
npm run build      # type check, build and prerender into dist/
npm run e2e        # needs the build and Google Chrome; accessibility, keyboard, four screen sizes
```

### The live data page

`web/live/` asks public nodes of BNB Smart Chain testnet, in the browser. [`read.ts`](../web/src/live/read.ts) puts all 1,152 questions about access rights into one call, so all answers come from one block, and gets all 39 receipts in one request. If a node does not answer, it asks the next one. The addresses, the opened amounts and the transactions to compare with come from `live.json` and `record.json`, which `npm run data` writes. Each part of the page says whether it is live or recorded. `npm run e2e` tests it with stand-ins for the nodes, including one that gives a charity a right it should not have.

### The send page

`web/send/` is a page on which a visitor ticks cards, seals the list in the browser and sends it to a practice season. It is part of the build only when `web/src/data/practice.json` names a season, as it does now. `npm run e2e` tests it with stand-ins for Zama, the node and the wallet. To run it with real encryption, a throw-away wallet and a local copy of the testnet:

```sh
cd measure
npm run fork                      # leave this running in its own terminal
npm run practice -- --rehearse    # in a second terminal: opens a practice season on the copy
cd ../web
npm run rehearse                  # builds the site for the copy, then ticks, seals, sends and checks who may open the answer
```

Afterwards run `npm run build` again, because this leaves a build for the local copy in `dist`. `npm run practice -- --wallet 0x...` opens a practice season on the public testnet and writes `practice.json`. It asks for the password of the key file and for a "yes", and needs 0.012 test BNB at the usual gas price.

### Records and publishing

After `npm run record` or `npm run live`, run `npm run data`. It copies the named fields into `src/data`. After `npm run season`, copy the new gas figures by hand into `web/src/content/evidence.ts` and `docs/EVIDENCE.md`. Without this `npm test` fails, because the gas of a list changes a little on every run. If you only wanted to try a script, put the old record back, for example with `git restore measure/results.json` in the `evencup` folder.

To publish, push the content of `web/dist` to the `gh-pages` branch once the tests on GitHub have passed.

## Diagrams and documents

All diagrams come from [`diagrams/draw.mjs`](diagrams/draw.mjs). It takes the colours and fonts from the site, so the two always match. It needs no packages.

```sh
node docs/diagrams/draw.mjs   # writes the .svg files
node docs/check.mjs           # links, headings, images, diagrams, and names of functions and errors
```

We looked at Mermaid, D2 and Graphviz first. They place boxes by themselves, which is quick, but the pictures would not share the site's cup, type and colours, and long labels are hard to control. So we place the boxes by hand and let the check catch what goes out of date.

## What runs on GitHub

[`test.yml`](../.github/workflows/test.yml) runs on every push to `main` and on every pull request: the contract tests in three parallel jobs, the script tests, the site's tests with build and browser, and the check of these documents.
