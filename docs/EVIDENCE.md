# Evidence

What we ran and what it shows. The commands are in [DEVELOPMENT.md](DEVELOPMENT.md).

- [One season on the public testnet](#one-season-on-the-public-testnet)
- [Gas, measured on a local copy](#gas-measured-on-a-local-copy)
- [The contract tests](#the-contract-tests)
- [The test on the site](#the-test-on-the-site)

## One season on the public testnet

On 26 December 2026 a whole season ran on BNB Smart Chain testnet: 39 transactions for 0.0132 tBNB in fees. We played all five roles with our own wallets, invented the families, and set a round to five minutes, so that a whole season fits in one day.

| Round | Withdrawn, public | Opened by the operator | Charities that opened "accepted" | Charities with the right to open an amount |
|---|---|---|---|---|
| 1 | [9,600](https://testnet.bscscan.com/tx/0x75580be1a1f3c512d0268d2f51956c9d9583492ea3e6fac432ae7aaf16bd2afd) | 5,900 for 48 families | 3 of 3 | 0 of 3 |
| 2 | [9,600](https://testnet.bscscan.com/tx/0x6b6bfe4ec0af21ddacf0bb89f5c40f054cfb767391094dfe3eb0712603f3c6e7) | 5,100 for 46 families | 3 of 3 | 0 of 3 |
| 3 | [9,600](https://testnet.bscscan.com/tx/0x81f827ac804cf4e012d8f8b9b28cc2a98b70dfae74aef88158aca4bcd55fefed) | 5,800 for 48 families | 3 of 3 | 0 of 3 |

- Season contract: [`0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19`](https://testnet.bscscan.com/address/0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19). Payout vault: [`0x9b8047a9f4c975ff8477ed27e55aa57f126d5246`](https://testnet.bscscan.com/address/0x9b8047a9f4c975ff8477ed27e55aa57f126d5246). Sourcify confirms that both were built from the source in this repository, with an exact match: [season](https://repo.sourcify.dev/97/0x6808bc2e9e01916a5f223d03cc3a6651bc3e1d19), [vault](https://repo.sourcify.dev/97/0x9b8047a9f4c975ff8477ed27e55aa57f126d5246).
- The operator opened all 64 amounts of each round through Zama, and they match what the published lists add up to. The families are invented, so we can show here what stays private in a real season.
- In each round every charity also tried to open one amount. The access list on the chain does not allow it, and Zama's SDK stopped each request there. `npm run check` reads the same list for all 64 amounts of each round.
- Anyone may hand in the key holders' signatures for a payment. Twice a stranger's program did it for us ([1](https://testnet.bscscan.com/tx/0x81f827ac804cf4e012d8f8b9b28cc2a98b70dfae74aef88158aca4bcd55fefed), [2](https://testnet.bscscan.com/tx/0xabf479cf0c6e9c10574f428f90a1e478695b3f574534755e2122defff467244e)), and the money went to the right place. The payment does not depend on us.
- After the season the sponsor got its 28,800 back. All 57,600 test dollars that went in came out again: this refund and three withdrawals of 9,600. Paying the families is the operator's step outside the chain.
- Zama's key holders take [at most 50 values in one request by default](https://docs.zama.org/protocol/changelog). [`opening.ts`](../measure/opening.ts) asks for 16 at a time.

You can ask the chain yourself, without a key or a wallet: [the live data page](https://niukhoa1.github.io/evencup/live/) reads who may open each amount and compares all 39 transactions with this record.

The full record is in [`live-season.json`](../measure/live-season.json). [`check.ts`](../measure/check.ts) compares it with the public chain and needs no key: every transaction, the deployed code and its settings, the payments, and who may open each amount and each charity's last answer. It also shows that the opened amounts follow from the published lists. Opening them again takes the owner's key, as it should.

## Gas, measured on a local copy

[`measure/season.ts`](../measure/season.ts) runs one round on a local copy of BSC testnet, with Zama's deployed contracts and real input proofs signed by the testnet relayer. Nothing is sent to the public chain.

Measured on 25 December 2026 ([`results.json`](../measure/results.json)). BNB Smart Chain allows at most 16,777,216 gas in one transaction.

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
- The season on the public testnet shows the next part: private values opened by their owners, through Zama's key holders.

## The contract tests

The main test is [`WhatACharitySees.t.sol`](../contracts/test/WhatACharitySees.t.sol). It runs whole seasons that differ only in the other charities' lists, then compares every event (except the bytes of the input proofs, where the mock keeps the values in clear), every withdrawal and the clear value of everything that one charity or the public may open. In a control run each exact total is published, and the same comparison notices it.

These tests use Zama's local mock. It keeps clear values, so whole seasons run in seconds and a test can compare every value. They check the logic and the access rights. The real encryption ran on the public testnet and on the local copy, as described above.

### Do the tests notice a broken contract?

[`contracts/breakages`](../contracts/breakages) breaks a copy of the contracts in 25 ways, one at a time: publishing the total, dropping the limit, refunding more than is left and so on. For each one a named test has to fail, after passing on the unbroken contracts. The last result is in [`results.json`](../contracts/breakages/results.json).

## The test on the site

- The three months were recorded with the real contracts and real encrypted lists on a local copy of BSC testnet. The families are invented.
- A random draw set the answers of all three months, and the recorder hashed them, before the first list was encrypted ([`record.ts`](../measure/record.ts)). The page shows a salted hash of the answers first, loads the answers only after you have answered, and checks the hash in your browser.
- Guessing gives about 6 of 12. Between 3 and 9 is what guessing gives about 96% of the time, and the page says so.
- The answers are a file of the site, so that it works without a server. The hash shows that they were fixed before you chose.
- A fair coin per family decides whether somebody else helps too, so the number differs from month to month and cannot be guessed from the month before.
- The words "accepted" and the amounts shown after opening are worked out from the invented lists with the same rule as the contract.
