import assert from "node:assert/strict";
import { test } from "node:test";
import type { Hex } from "viem";
import { openAll } from "./opening.ts";

const handles = Array.from({ length: 64 }, (_, i) => `0x${(i + 1).toString(16).padStart(64, "0")}` as Hex);

// Zama's key holders take at most 50 values in a request and never answer a larger one. The SDK does not check it.
test("opens 64 values, although a request may hold at most 50", async () => {
  const sizes: number[] = [];
  const values = await openAll(async (asked) => {
    sizes.push(asked.length);
    if (asked.length > 50) throw new Error("no answer");
    return Object.fromEntries(asked.map((a) => [a.encryptedValue, BigInt(a.encryptedValue) % 3n]));
  }, handles, "0x0000000000000000000000000000000000000001");
  assert.deepEqual(values, handles.map((h) => BigInt(h) % 3n));
  assert.equal(sizes.reduce((a, b) => a + b), 64);
});

test("a value that is missing from the answer is an error, not a zero", async () => {
  await assert.rejects(openAll(async () => ({}), handles.slice(0, 1), "0x0000000000000000000000000000000000000001"), /missing/);
});
