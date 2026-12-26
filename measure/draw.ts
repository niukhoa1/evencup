// The invented families of a recorded season, and the public part of its transactions.
//
// The clinic helps 20 families a month. For 12 of them a random coin decides whether another charity helps too.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { decodeEventLog, type Hex } from "viem";
import { Cup, Vault } from "./common.ts";

export const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
export const mask = (cards: number[]) => cards.reduce((m, h) => m | (1n << BigInt(h)), 0n);
export const limitOf = (card: number) => (card < 32 ? 1 : 2);
/** What the contract should pay for every card, from the open lists. */
export const unitsFor = (lists: number[][]) => range(0, 64).map((h) => Math.min(lists.filter((l) => l.includes(h)).length, limitOf(h)));

const coin = () => randomInt(2) === 1;
const pick = (from: number[], n: number) => {
  const left = [...from], out: number[] = [];
  while (out.length < n) out.push(left.splice(randomInt(left.length), 1)[0]);
  return out.sort((a, b) => a - b);
};

/** Cards 0-31 have a limit of one unit, cards 32-63 a limit of two. Only the latter can hide a second helper. */
function draw() {
  const asked = pick(range(32, 64), 12);
  const clinic = [...pick(range(0, 32), 8), ...asked];
  const food: number[] = [], refugee: number[] = [];
  for (const card of asked) {
    if (!coin()) continue; // nobody else helps this family
    const both = randomInt(4) === 0, first = coin();
    if (both || first) food.push(card);
    if (both || !first) refugee.push(card);
  }
  const others = range(0, 64).filter((h) => !asked.includes(h));
  food.push(...pick(others, 24 - food.length));
  refugee.push(...pick(others, 24 - refugee.length));
  const sort = (c: number[]) => c.sort((a, b) => a - b);
  return { asked, lists: [sort(clinic), sort(food), sort(refugee)] };
}

export interface Plan { month: number; asked: number[]; lists: number[][]; answers: string; salt: string; commitment: string }
/** A month's lists and answers, with the salted hash of the answers. */
export function plan(month: number): Plan {
  const { asked, lists } = draw();
  const answers = asked.map((h) => (lists[1].includes(h) || lists[2].includes(h) ? 1 : 0)).join("");
  const salt = randomBytes(16).toString("hex");
  const commitment = createHash("sha256").update(`evencup:${month}:${asked.join(",")}:${answers}:${salt}`).digest("hex");
  return { month, asked, lists, answers, salt, commitment };
}

export interface Log { address: string; topics: Hex[]; data: Hex }
const tokenEvents = [
  { type: "event", name: "ConfidentialTransfer", inputs: [{ name: "from", type: "address", indexed: true }, { name: "to", type: "address", indexed: true }, { name: "amount", type: "bytes32", indexed: true }] },
  { type: "event", name: "UnwrapRequested", inputs: [{ name: "receiver", type: "address", indexed: true }, { name: "unwrapRequestId", type: "bytes32", indexed: true }, { name: "amount", type: "bytes32", indexed: false }] },
];
const abis = [...Cup.abi, ...Vault.abi];
/** The events of our contracts and the token, with names for known addresses. Events of Zama's own contracts are only counted. */
export function readEvents(logs: Log[], names: Record<string, string>) {
  const label = (v: unknown) => (typeof v === "bigint" ? Number(v) : typeof v === "string" ? (names[v.toLowerCase()] ?? v) : v);
  const events: { name: string; args: Record<string, unknown> }[] = [];
  let zamaEvents = 0;
  for (const l of logs) {
    const ours = names[l.address.toLowerCase()];
    try {
      const e: any = decodeEventLog({ abi: (ours === "Token" ? tokenEvents : abis) as any, data: l.data, topics: l.topics as any });
      if (!ours) throw 0;
      events.push({ name: e.eventName, args: Object.fromEntries(Object.entries(e.args ?? {}).map(([k, v]) => [k, label(v)])) });
    } catch { zamaEvents++; }
  }
  return { events, zamaEvents };
}
