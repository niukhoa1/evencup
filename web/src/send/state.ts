// The steps of sending one sealed list, without a browser, a wallet or a chain.
import { CARDS, SEATS, type Hex } from "./config.ts";

export interface Sealed { ticks: Hex[]; proof: Hex }
export interface Receipt { hash: Hex; from: Hex; block: number; gas: number; round: number; answer: Hex }

export type Step =
  | "pick"      // ticking cards
  | "seal"      // the browser encrypts, Zama checks the proof
  | "check"     // the contract is asked, nothing is sent
  | "sealed"    // ready to be sent
  | "wallet"    // the wallet asks its owner
  | "network"   // sent, not yet in a block
  | "sent"      // in a block
  | "open"      // the answer is being opened
  | "opened";

export interface State {
  step: Step;
  ticks: boolean[];
  sealed?: Sealed;
  hash?: Hex;
  receipt?: Receipt;
  /** Whether the contract counts the list. Only the sender can open it. */
  counts?: boolean;
  error?: string;
}

export type Action =
  | { type: "tick"; card: number }
  | { type: "ticks"; ticks: boolean[] }
  | { type: "seal" }
  | { type: "sealed"; sealed: Sealed }
  | { type: "checked" }
  | { type: "send" }
  | { type: "hash"; hash: Hex }
  | { type: "sent"; receipt: Receipt }
  | { type: "open" }
  | { type: "opened"; counts: boolean }
  | { type: "failed"; error: string }
  /** The transaction is known to have failed, so the same list may be sent again. */
  | { type: "lost"; error: string }
  | { type: "again" };

export const start = (): State => ({ step: "pick", ticks: Array(CARDS).fill(false) });
export const count = (ticks: boolean[]) => ticks.filter(Boolean).length;
export const tooMany = (ticks: boolean[]) => count(ticks) > SEATS;
export const busy = (step: Step) => step === "seal" || step === "check" || step === "wallet" || step === "network" || step === "open";

/** Where a step that failed leaves the visitor. The network step stays: the transaction may still arrive. */
const BACK: Partial<Record<Step, Step>> = { seal: "pick", check: "pick", wallet: "sealed", network: "network", open: "sent" };

export function step(state: State, action: Action): State {
  const only = (...from: Step[]) => from.includes(state.step);
  switch (action.type) {
    case "tick": return only("pick") ? { ...state, error: undefined, ticks: state.ticks.map((t, i) => (i === action.card ? !t : t)) } : state;
    case "ticks": return only("pick") && action.ticks.length === CARDS ? { ...state, error: undefined, ticks: action.ticks } : state;
    case "seal": return only("pick") ? { step: "seal", ticks: state.ticks } : state;
    case "sealed": return only("seal") ? { ...state, step: "check", sealed: action.sealed } : state;
    case "checked": return only("check") ? { ...state, step: "sealed" } : state;
    case "send": return only("sealed") ? { ...state, step: "wallet", error: undefined } : state;
    case "hash": return only("wallet", "network") ? { ...state, step: "network", hash: action.hash, error: undefined } : state;
    case "sent": return only("network") ? { ...state, step: "sent", receipt: action.receipt, error: undefined } : state;
    case "open": return only("sent") ? { ...state, step: "open", error: undefined } : state;
    case "opened": return only("open") ? { ...state, step: "opened", counts: action.counts } : state;
    case "failed": return BACK[state.step] ? { ...state, step: BACK[state.step]!, error: action.error } : state;
    case "lost": return only("network") ? { ...state, step: "sealed", hash: undefined, error: action.error } : state;
    // The contract refuses the same sealed list twice, so a new one is always sealed again.
    // A transaction that never arrives must not lock the page, so a wait that ended with an error can be left.
    case "again": return busy(state.step) && !(state.step === "network" && state.error) ? state : { step: "pick", ticks: state.ticks };
  }
}

/** `n` cards chosen with the browser's random numbers. */
export function someCards(n: number, random: (below: number) => number): boolean[] {
  const left = Array.from({ length: CARDS }, (_, i) => i), ticks = Array<boolean>(CARDS).fill(false);
  for (let i = 0; i < n; i++) ticks[left.splice(random(left.length), 1)[0]] = true;
  return ticks;
}
