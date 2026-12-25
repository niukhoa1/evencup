import type { Guess } from "./types.ts";

/** What happens to one month on the page. "opened" only ever follows a check of the hash. */
export type Phase = "guessing" | "checking" | "opened" | "failed";

export interface MonthPlay {
  phase: Phase;
  guesses: (Guess | undefined)[];
  /** Set once, by the first and only opening of this month. */
  right?: number;
  hashMatches?: boolean;
}

export interface Play {
  /** Index of the month on screen. */
  month: number;
  /** True after the visitor poured their own 100. */
  poured: boolean;
  months: MonthPlay[];
}

export type Action =
  | { type: "pour" }
  | { type: "month"; month: number }
  | { type: "guess"; family: number; guess: Guess }
  | { type: "check" }
  | { type: "opened"; month: number; right: number; hashMatches: boolean }
  | { type: "failed"; month: number };

export const newPlay = (months = 3, families = 12): Play => ({
  month: 0,
  poured: false,
  months: Array.from({ length: months }, () => ({ phase: "guessing", guesses: Array(families).fill(undefined) })),
});

export const guessed = (m: MonthPlay) => m.guesses.filter(Boolean).length;
export const ready = (m: MonthPlay) => guessed(m) === m.guesses.length;

/** Sum over the months that are open. Shown as "right of asked", never as points. */
export const overall = (p: Play) => {
  const open = p.months.filter((m) => m.phase === "opened");
  return { months: open.length, right: open.reduce((n, m) => n + (m.right ?? 0), 0), of: open.reduce((n, m) => n + m.guesses.length, 0) };
};

export function play(state: Play, action: Action): Play {
  const change = (index: number, next: Partial<MonthPlay>): Play => ({
    ...state,
    months: state.months.map((m, i) => (i === index ? { ...m, ...next } : m)),
  });
  switch (action.type) {
    case "pour":
      return state.poured ? state : { ...state, poured: true };
    case "month":
      return action.month in state.months ? { ...state, month: action.month } : state;
    case "guess": {
      const now = state.months[state.month];
      // Once the answers are being opened a guess can no longer change.
      if (!state.poured || now.phase === "checking" || now.phase === "opened" || !(action.family in now.guesses)) return state;
      return change(state.month, { phase: "guessing", guesses: now.guesses.map((g, i) => (i === action.family ? action.guess : g)) });
    }
    case "check": {
      const now = state.months[state.month];
      return ready(now) && (now.phase === "guessing" || now.phase === "failed") ? change(state.month, { phase: "checking" }) : state;
    }
    case "opened":
      return state.months[action.month]?.phase === "checking"
        ? change(action.month, { phase: "opened", right: action.right, hashMatches: action.hashMatches })
        : state;
    case "failed":
      return state.months[action.month]?.phase === "checking" ? change(action.month, { phase: "failed" }) : state;
  }
}
