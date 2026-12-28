// The plain part of the live data page: no network and no drawing, so test/live.test.ts can check it.
import live from "../data/live.json" with { type: "json" };
import record from "../data/record.json" with { type: "json" };

export const MONTHS = 3, CARDS = 64, AMOUNTS = MONTHS * CARDS;
/** Cards 0 to 31 may get one unit of 100, cards 32 to 63 two. */
export const limitOf = (card: number) => (card < CARDS / 2 ? 100 : 200);

/** Everybody the page asks about. No address stands for everyone: then the question is whether the value was opened to all. */
export const readers: { name: string; address?: string }[] = [
  { name: "Clinic", address: record.charities[0] },
  { name: "Food bank", address: record.charities[1] },
  { name: "Refugee project", address: record.charities[2] },
  { name: "Sponsor", address: record.sponsor },
  { name: "Everyone" },
  { name: "Payout operator", address: record.operator },
];
export const QUESTIONS = AMOUNTS * readers.length;

/** What the nodes said. All answers about access rights are from the block named here. */
export interface Reading {
  node: string; block: number; at: number;
  /** The sealed values, month after month. */
  sealed: string[];
  /** For every reader, whether it may open each value. */
  may: boolean[][];
  withdrawals: number; rounds: number; withdrawal: number;
}
export interface Practice { closed: number; rounds: number; closesAt: number }
export const count = (answers: boolean[]) => answers.filter(Boolean).length;

/** A span of time in its two largest units: 28 d 21 h, 3 h 5 min, 4 min 10 s. */
export function span(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const [d, h, m] = [Math.floor(s / 86_400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60];
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}
export const ago = (seconds: number) => (seconds < 2 ? "just now" : seconds < 60 ? `${Math.floor(seconds)} seconds ago` : `${span(seconds)} ago`);

export interface Row { title: string; who: string; block: number; gas: number; feeWei: string; hash: string; arrivedIn?: string }
export const rows: Row[] = record.transactions;
export const senders = ["All senders", ...new Set(rows.map((r) => r.who))];
/** The fee in millionths of a test BNB, which keeps the column short. */
export const micro = (wei: string) => Number(wei) / 1e12;

export type Column = "step" | "who" | "block" | "gas" | "fee";
const value: Record<Column, (r: Row) => string | number> = { step: (r) => r.title, who: (r) => r.who, block: (r) => r.block, gas: (r) => r.gas, fee: (r) => micro(r.feeWei) };
export function arrange(all: Row[], who: string, by: Column, up: boolean): Row[] {
  const of = value[by];
  return all.filter((r) => who === senders[0] || r.who === who).sort((a, b) => {
    const [x, y] = [of(a), of(b)], order = typeof x === "string" ? x.localeCompare(y as string, "en") : x - (y as number);
    return (up ? order : -order) || a.block - b.block; // equal rows keep the order of the chain
  });
}

/** The parts of a transaction's receipt that the record can be compared with, as a node writes them. */
export interface Receipt { transactionHash: string; from: string; status: string; blockNumber: string; gasUsed: string; effectiveGasPrice: string }
const address: Record<string, string> = Object.fromEntries(readers.filter((r) => r.address).map((r) => [r.name, r.address!.toLowerCase()]));
/** Whether the chain says the same as the record: sender, result, block, gas and fee. */
export const agrees = (row: Row, r: Receipt | null | undefined) => !!r && r.transactionHash.toLowerCase() === row.hash && r.from.toLowerCase() === address[row.who]
  && r.status === (row.arrivedIn ? "0x0" : "0x1") && Number(r.blockNumber) === row.block && Number(r.gasUsed) === row.gas
  && BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice) === BigInt(row.feeWei);

export const season = live;
export const units = record.units;
