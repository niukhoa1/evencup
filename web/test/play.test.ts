import assert from "node:assert/strict";
import { test } from "node:test";
import { newPlay, overall, play, ready, type Action, type Play } from "../src/game/play.ts";

const run = (actions: Action[], from: Play = newPlay()) => actions.reduce(play, from);
const all: Action[] = Array.from({ length: 12 }, (_, family) => ({ type: "guess", family, guess: "only-us" }) as Action);

test("nothing can be guessed before the visitor has poured", () => {
  assert.deepEqual(run(all), newPlay());
  assert.ok(ready(run([{ type: "pour" }, ...all]).months[0]));
});

test("the answers open only when every family has a guess", () => {
  const eleven = run([{ type: "pour" }, ...all.slice(1), { type: "check" }]);
  assert.equal(eleven.months[0].phase, "guessing");
  assert.equal(run([{ type: "check" }], run([all[0]], eleven)).months[0].phase, "checking");
});

test("an opened month keeps its first score", () => {
  const open = run([{ type: "pour" }, ...all, { type: "check" }, { type: "opened", month: 0, right: 5, hashMatches: true }]);
  const later = run([{ type: "guess", family: 0, guess: "someone-else" }, { type: "check" }, { type: "opened", month: 0, right: 12, hashMatches: true }], open);
  assert.deepEqual(later, open);
  assert.deepEqual(overall(open), { months: 1, right: 5, of: 12 });
});

test("a result cannot arrive without a check, and a failed check can be repeated", () => {
  assert.equal(run([{ type: "opened", month: 1, right: 12, hashMatches: true }]).months[1].phase, "guessing");
  const failed = run([{ type: "pour" }, ...all, { type: "check" }, { type: "failed", month: 0 }]);
  assert.equal(failed.months[0].phase, "failed");
  assert.equal(run([{ type: "check" }], failed).months[0].phase, "checking");
});

test("a late result belongs to its own month", () => {
  const s = run([{ type: "pour" }, ...all, { type: "check" }, { type: "month", month: 1 }, { type: "opened", month: 0, right: 7, hashMatches: true }]);
  assert.equal(s.month, 1);
  assert.equal(s.months[0].right, 7);
  assert.equal(s.months[1].phase, "guessing");
});

test("months that do not exist are ignored", () => {
  assert.equal(run([{ type: "month", month: 9 }]).month, 0);
});
