import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { guessingGives, matchesCommitment, readSharedList, score, truth, verdict } from "../src/game/game.ts";
import type { Answers, Season } from "../src/game/types.ts";

const load = (name: string) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), "utf8"));
const season: Season = load("season");
const answers: Answers[] = load("answers");

test("the season file holds no answers", () => {
  const text = JSON.stringify(season);
  for (const word of ["answers", "salt", "foodBank", "refugeeProject", "units", "reveal"]) assert.ok(!text.includes(`"${word}"`), word);
  for (const a of answers) assert.ok(!text.includes(a.salt));
});

for (const [i, m] of season.months.entries()) {
  const a = answers[i];
  test(`month ${m.month}: the answers match the hash and nothing else does`, async () => {
    assert.equal(a.month, m.month);
    assert.ok(await matchesCommitment(m, a));
    const flipped = (a.answers[0] === "1" ? "0" : "1") + a.answers.slice(1);
    assert.ok(!(await matchesCommitment(m, { ...a, answers: flipped })));
  });
  test(`month ${m.month}: the lists, the limits and the amounts agree`, () => {
    assert.equal(m.asked.length, 12);
    const lists = [m.clinic, a.foodBank, a.refugeeProject];
    for (const l of lists) {
      assert.ok(l.length <= season.seats);
      assert.equal(new Set(l).size, l.length);
    }
    for (const card of m.asked) {
      assert.ok(m.clinic.includes(card));
      assert.equal(season.limits[card], 2);
    }
    season.limits.forEach((limit, card) =>
      assert.equal(a.units[card], Math.min(limit, lists.filter((l) => l.includes(card)).length)));
    assert.deepEqual(readSharedList(m, a), truth(a));
    assert.equal(score(readSharedList(m, a), a), 12);
    assert.equal(new Set(m.sealedAmounts).size, season.cards);
  });
}

test("only known public fields are in the season file", () => {
  const keys = (o: object) => Object.keys(o).sort().join(" ");
  assert.equal(keys(season), "cards date float forkBlock limits months record seats unit what withdrawal");
  for (const m of season.months) assert.equal(keys(m), "acceptedBit asked clinic commitment exampleCiphertext month sealedAmounts");
  for (const r of season.record) assert.equal(keys(r), "block calldataBytes events from gas localHash month title zamaEvents");
});

test("gas says nothing about the lists", () => {
  const gas = (title: string) => season.record.filter((r) => r.title === title).map((r) => r.gas);
  const [one, two, three] = gas("Close month");
  assert.equal(one, two);
  // The last close also stores that the season is finished. The same extra appears whatever the lists are.
  assert.equal(three - two, 224);
  assert.equal(new Set(gas("Withdraw")).size, 1);
  for (const m of season.months) {
    const sent = season.record.filter((r) => r.month === m.month && r.title === "Send list");
    assert.equal(sent.length, 3);
    assert.equal(new Set(sent.map((r) => r.calldataBytes)).size, 1);
    // Zero bytes in a ciphertext are cheaper, 12 gas each. Nothing else may differ.
    const g = sent.map((r) => r.gas);
    assert.ok(Math.max(...g) - Math.min(...g) < 400, String(g));
    for (const x of g) assert.equal(Math.abs(x - g[0]) % 12, 0);
  }
});

test("the public steps have the same shape every month", () => {
  for (const title of ["Close month", "Withdraw"]) {
    const rows = season.record.filter((r) => r.title === title);
    assert.equal(rows.length, 3);
    const shape = (r: (typeof rows)[number]) => JSON.stringify([r.from, r.calldataBytes, r.events.map((e) => e.name), r.zamaEvents]);
    assert.equal(new Set(rows.map(shape)).size, 1, title);
  }
});

test("what guessing gives", () => {
  assert.equal(guessingGives(0, 12), 1);
  assert.ok(Math.abs(guessingGives(3, 9) - 0.9614) < 1e-3);
  assert.ok(Math.abs(guessingGives(10, 12) - 0.0193) < 1e-3);
});

test("a score needs every guess, and a lucky score is called luck", () => {
  assert.throws(() => score(["only-us"], answers[0]));
  assert.throws(() => score(Array(12).fill(undefined), answers[0]));
  for (let right = 0; right <= 12; right++) {
    assert.equal(/luck/.test(verdict(right)), right < 3 || right > 9);
    assert.doesNotMatch(verdict(right), /\b(win|won|beat|bet|odds)\b/i);
  }
});
