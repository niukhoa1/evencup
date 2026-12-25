import type { Answers, Guess, Month } from "./types.ts";

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The text that was hashed when the month was recorded. */
export const commitmentText = (m: Pick<Month, "month" | "asked">, a: Pick<Answers, "answers" | "salt">) =>
  `evencup:${m.month}:${m.asked.join(",")}:${a.answers}:${a.salt}`;

/** True when the opened answers are the ones that were fixed before the guess. */
export async function matchesCommitment(m: Month, a: Answers): Promise<boolean> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(commitmentText(m, a)));
  return hex(digest) === m.commitment;
}

export const truth = (a: Pick<Answers, "answers">): Guess[] =>
  [...a.answers].map((c) => (c === "1" ? "someone-else" : "only-us"));

/** Right answers out of 12. Every family needs a guess. */
export function score(guesses: readonly (Guess | undefined)[], a: Pick<Answers, "answers">): number {
  const right = truth(a);
  if (guesses.length !== right.length || guesses.some((g) => !g)) throw new Error("Every family needs a guess");
  return right.filter((t, i) => t === guesses[i]).length;
}

/** The old way: read the other two lists. This is always right. */
export const readSharedList = (m: Month, a: Answers): Guess[] =>
  m.asked.map((card) => (a.foodBank.includes(card) || a.refugeeProject.includes(card) ? "someone-else" : "only-us"));

function choose(n: number, k: number): number {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return c;
}

/** Chance that pure guessing gets between `from` and `to` of `n` right. */
export function guessingGives(from: number, to: number, n = 12): number {
  let p = 0;
  for (let k = Math.max(0, from); k <= Math.min(n, to); k++) p += choose(n, k);
  return p / 2 ** n;
}

/** One honest sentence about a score. A high score by luck is called luck. */
export function verdict(right: number, n = 12): string {
  const percent = (p: number) => (p < 0.01 ? "less than 1%" : `about ${Math.round(p * 100)}%`);
  if (right >= 3 && right <= 9) return `Guessing lands between 3 and 9 ${percent(guessingGives(3, 9, n))} of the time. So did you.`;
  if (right > 9) return `Guessing gets ${right} or more ${percent(guessingGives(right, n, n))} of the time. That is luck: play the other months to check.`;
  return `Guessing gets ${right} or fewer ${percent(guessingGives(0, right, n))} of the time. That is luck too: play the other months to check.`;
}
