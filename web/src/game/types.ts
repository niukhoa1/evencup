/** What the page shows of one month before the answers. The answers are in a separate file. */
export interface Month {
  month: number;
  /** The 12 cards the player is asked about. All have a limit of two units. */
  asked: number[];
  /** The clinic's own list. */
  clinic: number[];
  /** One handle per card: the capped amount, still encrypted. */
  sealedAmounts: string[];
  /** The clinic's own bit "list accepted", still encrypted. */
  acceptedBit: string;
  /** The first of the 64 encrypted ticks the clinic sent. */
  exampleCiphertext: string;
  /** SHA-256 of the answers and a random salt. The recorder makes all three before it encrypts the first list. */
  commitment: string;
}

export interface Answers {
  month: number;
  /** One character per asked card: "1" when another charity helps too. */
  answers: string;
  salt: string;
  foodBank: number[];
  refugeeProject: number[];
  /** Units paid per card. */
  units: number[];
}

export interface RecordEntry {
  month: number;
  title: string;
  from: string;
  gas: number;
  calldataBytes: number;
  block: number;
  localHash: string;
  events: { name: string; args: Record<string, unknown> }[];
  zamaEvents: number;
}

export interface Season {
  what: string;
  date: string;
  forkBlock: number;
  cards: number;
  seats: number;
  unit: number;
  limits: number[];
  withdrawal: number;
  float: number;
  months: Month[];
  record: RecordEntry[];
}

export type Guess = "only-us" | "someone-else";
