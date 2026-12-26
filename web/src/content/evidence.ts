// Facts shown on the page. test/evidence.test.ts checks the test names, the test count and the gas table.

export interface Rule {
  title: string;
  text: string;
  file: "Evencup.t.sol" | "WhatACharitySees.t.sol";
  tests: string[];
}

export const rules: Rule[] = [
  {
    title: "A charity gets no answer about an overlap",
    text: "Two whole seasons that differ only in the other charities' lists look the same to it: the same events, the same withdrawals, the same readable values.",
    file: "WhatACharitySees.t.sol",
    tests: ["test_nobodyElseHelpsVersusEverybodyHelps", "test_anEmptyListLooksLikeAFullOne"],
  },
  {
    title: "No card goes over its limit",
    text: "Three offers of 100 on a card with a limit of 200 pay 200.",
    file: "Evencup.t.sol",
    tests: ["test_threeOffersAreCappedAtTheLimit", "testFuzz_everyCardIsMinOfVotesAndLimit"],
  },
  {
    title: "No charity can tick more cards than its seats",
    text: "A list that is too long is ignored while it is still sealed, and the last valid one stays. Only that charity can open the one bit that says so.",
    file: "Evencup.t.sol",
    tests: ["test_tooManyTicksKeepTheLastValidList", "test_acceptedBitBelongsToItsCharity"],
  },
  {
    title: "The withdrawal never changes",
    text: "It happens once for every closed month and is always 9,600, even if nobody was helped.",
    file: "Evencup.t.sol",
    tests: ["test_constantWithdrawalWorksInAnEmptySeason", "test_noWithdrawalBeforeARoundCloses"],
  },
  {
    title: "Our contracts cannot add access later",
    text: "The two contracts have no owner, no upgrade path and no function that grants read access afterwards. The token's owner and Zama's key holders are listed below.",
    file: "Evencup.t.sol",
    tests: ["test_completeListOfReadRights", "test_nobodyCanOpenStoredTicks"],
  },
  {
    title: "No charity can stop a running season",
    text: "Anyone can close a month, trigger the withdrawal and settle. The money arrives once Zama's key holders have opened the public amount.",
    file: "Evencup.t.sol",
    tests: ["test_anybodyCanTriggerTheWithdrawal", "testFuzz_settlingReturnsEverythingAndSaysNothing"],
  },
];

export const testCount = 41;

/** Gas on a local copy of BNB Smart Chain testnet, from measure/results.json. */
export const gas = [
  { step: "Send one list of 64 cards", key: "submit 1", alone: 10_798_261, shared: 10_798_273 },
  { step: "Close the month", key: "close", alone: 11_808_699, shared: 11_808_699 },
  { step: "Withdraw", key: "withdraw", alone: 453_956, shared: 453_956 },
  { step: "Settle after one month", key: "settle", alone: 1_814_546, shared: 1_814_546 },
] as const;
export const gasCap = 16_777_216;
/** The largest gas difference between the two runs for any of the three lists. */
export const listNoise = 108;
export const largestClose = 14_743_433;

export const readers = [
  { who: "A charity", opens: "Whether its own list was accepted", sealed: "Other lists, votes, amounts and totals" },
  { who: "The payout operator", opens: "The capped amount of every card", sealed: "Any charity's list, and how much was offered above the limit" },
  { who: "The family", opens: "A paper slip with its amount", sealed: "Anything on chain. It needs no wallet" },
  { who: "The public", opens: "Cards, limits, seats, who sent a list and when, the constant withdrawal", sealed: "Everything encrypted" },
  { who: "Zama's key holders, enough of them together", opens: "Everything", sealed: "Nothing" },
  { who: "The owner of the confidential token", opens: "Token amounts including monthly totals, if it adds an observer", sealed: "Lists and amounts per card" },
] as const;

export const limits = [
  { title: "Charities can still compare lists", text: "Two charities can always do that outside the system. Evencup only makes it unnecessary." },
  { title: "The payout operator is trusted", text: "Where it pays 200, it knows that at least two charities helped. Together with one charity it can work out more. If only one charity changes its list in a month, it can link the changed amounts to that charity." },
  { title: "A missing list is visible", text: "If a charity sends no new list in a month, its last one is used again, and everybody can see that." },
  { title: "A slip can speak", text: "A family that shows its slip can tell a charity whether others helped." },
  { title: "The operator holds a surplus", text: "It receives 9,600 every month and pays out only what the lists add up to. After three full months the contract returns nothing to the charities. Reporting the exact difference in public would give the total away. How charities check the surplus has to be agreed off chain. This prototype does not solve it." },
  { title: "Hiding the total ties up money", text: "A sponsor pays 28,800 in advance for three months and gets all of it back at the end." },
  { title: "Cards need a careful desk", text: "The desk that hands out cards knows who holds which one. One family, one card is assumed, not solved." },
  { title: "The public season was ours alone", text: "On the public testnet we held all five wallets, invented the families and could close a month after five minutes. The gas table and the three months to guess come from a local copy. The contract tests run on Zama's local mock, which keeps clear values: they check the logic and the access rights, not the encryption." },
] as const;
