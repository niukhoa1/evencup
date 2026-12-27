import assert from "node:assert/strict";
import { test } from "node:test";
import { bscTestnet as zama } from "@zama-fhe/sdk/chains";
import { ACCESS_LIST, practiceFrom, PUBLIC_RPC } from "../src/send/config.ts";
import { explain, Shown } from "../src/send/problem.ts";
import { count, someCards, start, step, tooMany, type Action, type Receipt, type State } from "../src/send/state.ts";

const sealed = { ticks: ["0x01"], proof: "0x02" } as const;
const receipt: Receipt = { hash: "0xaa", from: "0xbb", block: 1, gas: 2, round: 1, answer: "0xcc" };
const run = (actions: Action[], from: State = start()) => actions.reduce(step, from);
const toSealed: Action[] = [{ type: "tick", card: 5 }, { type: "seal" }, { type: "sealed", sealed: { ...sealed, ticks: [...sealed.ticks] } }, { type: "checked" }];
const toNetwork: Action[] = [...toSealed, { type: "send" }, { type: "hash", hash: "0xaa" }];

test("a list goes from ticks to an opened answer", () => {
  const steps = [...toNetwork, { type: "sent", receipt }, { type: "open" }, { type: "opened", counts: true }] as Action[];
  const seen = steps.map((_, i) => run(steps.slice(0, i + 1)).step);
  assert.deepEqual(seen, ["pick", "seal", "check", "sealed", "wallet", "network", "sent", "open", "opened"]);
  assert.equal(run(steps).counts, true);
});

test("the ticks cannot change once they are being sealed", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const state = run(toNetwork.slice(0, n));
    assert.equal(step(state, { type: "tick", card: 9 }), state);
    assert.equal(step(state, { type: "ticks", ticks: start().ticks }), state);
  }
});

test("a new list is never made from an old sealed one", () => {
  const again = run([...toSealed, { type: "again" }]);
  assert.equal(again.step, "pick");
  assert.equal(again.sealed, undefined);
  assert.equal(count(again.ticks), 1);
  const sending = run(toNetwork);
  assert.equal(step(sending, { type: "again" }), sending, "not while a transaction is on its way");
});

test("a failure goes back to where the visitor can act", () => {
  const failed = (actions: Action[]) => run([...actions, { type: "failed", error: "x" }]);
  assert.equal(failed(toSealed.slice(0, 2)).step, "pick");
  assert.equal(failed(toSealed.slice(0, 3)).step, "pick");
  assert.equal(failed(toNetwork.slice(0, 5)).step, "sealed");
  assert.equal(failed(toNetwork).step, "network", "the transaction may still arrive, so it cannot be sent twice");
  assert.equal(failed(toNetwork).hash, "0xaa");
  assert.equal(run([...toNetwork, { type: "failed", error: "x" }, { type: "again" }]).step, "pick", "a transaction that never arrives does not lock the page");
  assert.equal(run([...toNetwork, { type: "lost", error: "x" }]).step, "sealed");
});

test("random ticks are the asked number of different cards", () => {
  for (const n of [0, 1, 20, 64]) assert.equal(count(someCards(n, (below) => below - 1)), n);
  assert.equal(tooMany(someCards(32, () => 0)), false);
  assert.equal(tooMany(someCards(33, () => 0)), true);
});

test("the practice season is empty until its two addresses are known", () => {
  const a = `0x${"1".repeat(40)}`, b = `0x${"2".repeat(40)}`;
  assert.equal(practiceFrom(null, {}), null);
  assert.deepEqual(practiceFrom({ season: a, seat: b }, {}), { season: a, seat: b, rpc: PUBLIC_RPC });
  assert.deepEqual(practiceFrom({ season: a, seat: a }, { VITE_SEASON: b, VITE_SEAT: b, VITE_RPC: "http://x" }), { season: b, seat: b, rpc: "http://x" });
  assert.throws(() => practiceFrom({ season: a, seat: "0x12" }, {}));
});

test("the access list is the one of Zama's SDK", () => {
  assert.equal(ACCESS_LIST, zama.aclContractAddress);
});

test("errors become a sentence with a next move", () => {
  const nested = (cause: object) => Object.assign(new Error("outer"), { cause: Object.assign(new Error("inner"), cause) });
  assert.match(explain(nested({ code: 4001 }), "other"), /You said no/);
  assert.equal(explain(nested({ name: "SigningRejectedError" }), "other", "stays sealed"), "stays sealed");
  assert.match(explain(nested({ data: { errorName: "WrongPhase" } }), "other"), /has ended/);
  assert.match(explain(nested({ code: -32002 }), "other"), /already asking/);
  assert.equal(explain(nested({ code: -32002, details: "request timed out" }), "other"), "other", "a slow node is not a wallet");
  assert.match(explain(nested({ code: -32603, message: "Condition of use not satisfied (denied by the user?)" }), "other"), /You said no/);
  assert.equal(explain(new Shown("as it is"), "other"), "as it is");
  assert.equal(explain(new Error("0x1234 stack"), "other"), "other");
  assert.equal(explain("text", "other"), "other");
});
