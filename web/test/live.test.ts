import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { agrees, ago, arrange, count, micro, QUESTIONS, readers, rows, senders, span, units, type Receipt } from "../src/live/facts.ts";
import { rules } from "../src/content/evidence.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const season = JSON.parse(read("measure/live-season.json"));

test("the page asks about every amount for everybody who took part, and for everyone", () => {
  assert.equal(QUESTIONS, 1152);
  assert.deepEqual(readers.map((r) => r.address), [...season.addresses.charities, season.addresses.sponsor, undefined, season.addresses.operator]);
  assert.equal(new Set(readers.map((r) => r.address)).size, readers.length);
  assert.equal(count([true, false, true]), 2);
});

test("the opened amounts are the recorded ones", () => {
  assert.deepEqual(units, season.rounds.map((r: any) => r.opened.units));
});

const receiptOf = (r: (typeof rows)[number]): Receipt => ({
  transactionHash: r.hash, from: season.transactions.find((t: any) => t.hash === r.hash).from === "Sponsor" ? season.addresses.sponsor : season.addresses.charities[["Clinic", "Food bank", "Refugee project"].indexOf(r.who)],
  status: r.arrivedIn ? "0x0" : "0x1", blockNumber: `0x${r.block.toString(16)}`, gasUsed: `0x${r.gas.toString(16)}`, effectiveGasPrice: `0x${(BigInt(r.feeWei) / BigInt(r.gas)).toString(16)}`,
});

test("a receipt only agrees when sender, result, block, gas and fee are all the same", () => {
  assert.equal(rows.length, season.transactions.length);
  for (const r of rows) assert.ok(agrees(r, receiptOf(r)), r.title);
  const good = receiptOf(rows[3]);
  for (const change of [{ from: season.addresses.operator }, { status: "0x0" }, { blockNumber: "0x1" }, { gasUsed: "0x1" }, { effectiveGasPrice: "0x1" }, { transactionHash: rows[4].hash }]) assert.ok(!agrees(rows[3], { ...good, ...change }), JSON.stringify(change));
  assert.ok(!agrees(rows[3], undefined));
  const late = rows.find((r) => r.arrivedIn)!;
  assert.ok(!agrees(late, { ...receiptOf(late), status: "0x1" }), "a failed transaction must have failed");
});

test("the table sorts and filters without losing a row", () => {
  const gas = arrange(rows, senders[0], "gas", false).map((r) => r.gas);
  assert.equal(gas.length, rows.length);
  assert.deepEqual(gas, [...gas].sort((a, b) => b - a));
  assert.deepEqual(arrange(rows, senders[0], "block", true), rows);
  assert.equal(senders.slice(1).reduce((n, who) => n + arrange(rows, who, "step", true).length, 0), rows.length);
  assert.ok(arrange(rows, "Clinic", "fee", true).every((r) => r.who === "Clinic"));
  assert.equal(micro("2100000000000").toFixed(2), "2.10");
});

test("the sentence about the gas of the public season is true", () => {
  const closes = season.transactions.filter((t: any) => /^close-\d$/.test(t.key)).map((t: any) => t.gas);
  const local = JSON.parse(read("measure/recorded-season.json")).record.filter((r: any) => r.title === "Close month").map((r: any) => r.gas);
  assert.equal(closes[0], closes[1]);
  assert.deepEqual(closes, local, "the last close costs more on the local copy too, by the same amount");
  assert.notDeepEqual(season.rounds[0].lists, season.rounds[1].lists);
  assert.match(read("contracts/src/Evencup.sol"), /if \(round == rounds\) phase = Phase\.Finished;/);
});

test("times are short and never negative", () => {
  assert.deepEqual([span(-5), span(42), span(250), span(11_100), span(2_505_600)], ["0 s", "42 s", "4 min 10 s", "3 h 5 min", "29 d 0 h"]);
  assert.deepEqual([ago(0.4), ago(12.7), ago(61)], ["just now", "12 seconds ago", "1 min 1 s ago"]);
});

test("the page keeps its promises about words", () => {
  const text = ["LiveData.tsx", "board.tsx", "charts.tsx", "ledger.tsx", "facts.ts", "read.ts"].map((f) => read(`web/src/live/${f}`)).join("\n") + read("web/live/index.html") + JSON.stringify(rules);
  assert.doesNotMatch(text, /—|–/);
  assert.doesNotMatch(text, /trustless|anonymous|impossible|fraud.?proof|nobody can ever/i);
});
