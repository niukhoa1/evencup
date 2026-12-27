// Turns what a wallet, a node or Zama's relayer throws into a sentence with a next move.

/** An error whose text is already meant for the visitor. */
export class Shown extends Error {}

interface Raw { code?: unknown; name?: string; message?: string; shortMessage?: string; details?: string; errorName?: string; data?: { errorName?: string }; cause?: unknown }

/** The error and everything that caused it, outermost first. */
function chain(error: unknown): Raw[] {
  const all: Raw[] = [];
  for (let e = error; e && typeof e === "object" && all.length < 10; e = (e as Raw).cause) all.push(e as Raw);
  return all;
}
export const refusedByOwner = (error: unknown) => chain(error).some((e) => e.code === 4001 || e.code === "ACTION_REJECTED" || /user (rejected|denied)|(rejected|denied) by (the )?user|SigningRejected/i.test(`${e.name} ${e.message}`));

const CONTRACT: Record<string, string> = {
  WrongPhase: "This practice season has ended, so the contract takes no more lists.",
  SameListAgain: "The contract already has this sealed list. Seal your list again: every sealing looks different.",
  OtherOrder: "The sealed list was changed on the way. Please seal your list again.",
  NotPaid: "The seat of this practice season is empty. Please try later.",
};

/** `refused` is what to say when the owner of the wallet said no. */
export function explain(error: unknown, otherwise: string, refused = "You said no in your wallet. Nothing was sent."): string {
  if (error instanceof Shown) return error.message;
  if (refusedByOwner(error)) return refused;
  const all = chain(error);
  for (const e of all) {
    const name = e.data?.errorName ?? e.errorName;
    if (name && CONTRACT[name]) return CONTRACT[name];
    // Nodes use the same number for "request timed out".
    if (e.code === -32002 && !/timed? ?out/i.test(`${e.message} ${e.details}`)) return "Your wallet is already asking you something. Open it and answer there first.";
  }
  if (all.some((e) => /insufficient funds/i.test(`${e.message}`))) return "This wallet does not hold enough test BNB for the fee.";
  return otherwise;
}
