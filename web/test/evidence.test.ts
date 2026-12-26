import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as facts from "../src/content/evidence.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const suites = { "Evencup.t.sol": read("contracts/test/Evencup.t.sol"), "WhatACharitySees.t.sol": read("contracts/test/WhatACharitySees.t.sol") };
const testsIn = (source: string) => [...source.matchAll(/function (test\w+)\(/g)].map((m) => m[1]);

test("every rule names tests that exist", () => {
  for (const rule of facts.rules) for (const name of rule.tests) assert.ok(testsIn(suites[rule.file]).includes(name), name);
});

test("the number of tests is the real one", () => {
  assert.equal(Object.values(suites).flatMap(testsIn).length, facts.testCount);
});

test("every way of breaking the contracts names a line and a test that exist", () => {
  const all = JSON.parse(read("contracts/breakages/breakages.json"));
  for (const b of all) {
    assert.equal(read(`contracts/${b.file}`).replaceAll("\r\n", "\n").split(b.find).length, 2, b.what);
    assert.ok(Object.values(suites).flatMap(testsIn).includes(b.noticedBy), b.noticedBy);
  }
});

test("the breakages were run on these contracts and tests, and all were noticed", async () => {
  const { sourcesHash } = await import("../../contracts/breakages/run.mjs" as string);
  const result = JSON.parse(read("contracts/breakages/results.json"));
  assert.equal(result.sources, sourcesHash(), "run `node breakages/run.mjs` in contracts again");
  assert.equal(result.breakages, JSON.parse(read("contracts/breakages/breakages.json")).length);
  assert.equal(result.noticed, result.breakages);
});

test("the public amounts follow from the setup", () => {
  const season = JSON.parse(read("measure/recorded-season.json"));
  const price = 3 * season.seats * season.unit;
  assert.equal(season.withdrawal, price);
  assert.equal(season.float, 3 * price);
  const text = JSON.stringify(facts);
  assert.ok(text.includes(price.toLocaleString("en-US")) && text.includes(season.float.toLocaleString("en-US")));
});

test("the gas figures are the measured ones", () => {
  const measured = JSON.parse(read("measure/results.json"));
  for (const g of facts.gas) {
    const row = measured.rows.find((r: any) => r.step === g.key);
    assert.deepEqual([g.alone, g.shared], [row.gasAlone, row.gasShared], g.step);
  }
  const lists = measured.rows.filter((r: any) => r.step.startsWith("submit"));
  assert.equal(lists.length, 3);
  assert.equal(facts.listNoise, Math.max(...lists.map((r: any) => Math.abs(r.gasAlone - r.gasShared))));
  assert.equal(facts.gasCap, measured.transactionGasCap);
  assert.equal(facts.largestClose, measured.largestSeason.closeGas);
});

test("the public season on the page is the recorded one", () => {
  const season = JSON.parse(read("measure/live-season.json")), page = JSON.parse(read("web/src/data/live.json"));
  assert.equal(season.chainId, 97);
  assert.equal(page.months.length, 3);
  for (const [i, m] of page.months.entries()) {
    const { lists, opened } = season.rounds[i];
    const due = Array.from({ length: 64 }, (_, h) => Math.min(lists.filter((l: number[]) => l.includes(h)).length, h < 32 ? 1 : 2));
    assert.deepEqual(opened.units, due);
    assert.deepEqual([m.withdrawn, m.paid, m.families, m.accepted, m.denied], [9600, 100 * due.reduce((a, b) => a + b), due.filter(Boolean).length, 3, 3]);
  }
  assert.equal(new Set(page.months.map((m: any) => m.paid)).size, 3, "the page says that the opened total differs every month");
  assert.equal(new Set(page.transactions.map((t: any) => t.hash)).size, season.transactions.length);
  for (const hash of [...page.months.map((m: any) => m.payment), ...page.transactions.map((t: any) => t.hash)]) assert.match(hash, /^0x[0-9a-f]{64}$/);
});

test("the page keeps its promises about words", () => {
  const text = JSON.stringify(facts);
  assert.doesNotMatch(text, /—|–/);
  assert.doesNotMatch(text, /trustless|anonymous|impossible|fraud.?proof|nobody can ever|\bfirst (?:of|ever)\b/i);
});

test("the page's data is the current output of the build script", async () => {
  const { build } = await import("../scripts/data.ts");
  for (const [name, value] of Object.entries(build())) {
    assert.deepEqual(JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), "utf8")), value, name);
  }
});
