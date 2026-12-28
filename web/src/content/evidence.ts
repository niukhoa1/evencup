// Facts shown on the page. test/evidence.test.ts checks the test names, the test count and the gas table.

import { practice } from "../send/config.ts";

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
    text: "The two contracts have no owner, no upgrade path and no function that grants read access afterwards.",
    file: "Evencup.t.sol",
    tests: ["test_completeListOfReadRights", "test_nobodyCanOpenStoredTicks"],
  },
  {
    title: "No charity can stop a running season",
    text: "Anyone can close a month, trigger the withdrawal and settle.",
    file: "Evencup.t.sol",
    tests: ["test_anybodyCanTriggerTheWithdrawal", "testFuzz_settlingReturnsEverythingAndSaysNothing"],
  },
];

export const testCount = 48;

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
  { who: "Zama's key holders", opens: "Each holds one share of the key. Enough of them together open a value when the access list on the chain allows it", sealed: "Any value, for one key holder alone" },
] as const;

const app = practice
  ? { title: "Ready: sealing in the browser", text: "Tick your families, seal the list in the browser and send it with your own wallet." }
  : { title: "Next: an app for charities", text: "Tick your families and seal the list in the browser." };

export const path = [
  { title: "Ready: contracts and tests", text: "48 tests, and 25 deliberate breakages that are all noticed. Token, limits, seats and month length are settings of each season." },
  { title: "Ready: a full public season", text: "39 transactions on BNB Smart Chain testnet, with verified source and a live page that compares them with the chain." },
  { title: "Ready: mainnet addresses", text: "The contracts choose Zama's addresses by chain. The version we use already includes BNB Smart Chain mainnet." },
  app,
  { title: "Next: private payout checks", text: "Charities check the payouts together, while the real total stays private." },
  { title: "Then: a pilot, an audit, mainnet", text: "A season with charities, a security audit, and the same contracts on BNB Smart Chain mainnet." },
] as const;
