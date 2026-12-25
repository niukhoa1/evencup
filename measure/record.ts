// Records one season of three months on a local fork of BSC testnet, for the "Can you tell who helped?" page.
//
// The clinic helps 20 families a month. For 12 of them a random coin decides whether another charity helps too. All
// three months are drawn and hashed before the first list is encrypted. The page shows the hash before the player
// guesses, and keeps the answers in a separate file.
//
//   npm run fork     (in one terminal)
//   npm run record   (in another)
import { createHash, randomBytes, randomInt } from "node:crypto";
import { writeFileSync } from "node:fs";
import { decodeEventLog, encodeDeployData, type Address, type Hex, type TransactionReceipt } from "viem";
import {
  CUSDC, Cup, UNIT, USDC, Vault, WITHDRAWAL, call, charities, deployer, encryptList, erc20, fork, forkBlock, operator, sdkFor, send,
  sponsor, test,
} from "./harness.ts";

const MONTHS = 3;
const members = charities.slice(0, 3);
const coin = () => randomInt(2) === 1;
const pick = (from: number[], n: number) => {
  const left = [...from], out: number[] = [];
  while (out.length < n) out.push(left.splice(randomInt(left.length), 1)[0]);
  return out.sort((a, b) => a - b);
};
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const mask = (cards: number[]) => cards.reduce((m, h) => m | (1n << BigInt(h)), 0n);
const limitOf = (card: number) => (card < 32 ? 1 : 2);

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

/** A month's lists and answers, with the salted hash of the answers. */
function plan(month: number) {
  const { asked, lists } = draw();
  const answers = asked.map((h) => (lists[1].includes(h) || lists[2].includes(h) ? 1 : 0)).join("");
  const salt = randomBytes(16).toString("hex");
  const commitment = createHash("sha256").update(`evencup:${month}:${asked.join(",")}:${answers}:${salt}`).digest("hex");
  return { month, asked, lists, answers, salt, commitment };
}
const plans = Array.from({ length: MONTHS }, (_, i) => plan(i + 1));

const names: Record<string, string> = {};
const abis = [...Cup.abi, ...Vault.abi];
const tokenEvents = [
  { type: "event", name: "ConfidentialTransfer", inputs: [{ name: "from", type: "address", indexed: true }, { name: "to", type: "address", indexed: true }, { name: "amount", type: "bytes32", indexed: true }] },
  { type: "event", name: "UnwrapRequested", inputs: [{ name: "receiver", type: "address", indexed: true }, { name: "unwrapRequestId", type: "bytes32", indexed: true }, { name: "amount", type: "bytes32", indexed: false }] },
];
const label = (v: unknown) => (typeof v === "bigint" ? Number(v) : typeof v === "string" ? (names[v.toLowerCase()] ?? v) : v);

/** The public part of a transaction. Events of Zama's own contracts are only counted. */
async function entry(month: number, title: string, from: string, r: TransactionReceipt) {
  const events: { name: string; args: Record<string, unknown> }[] = [];
  let zamaEvents = 0;
  for (const l of r.logs) {
    const ours = names[l.address.toLowerCase()];
    try {
      const e: any = decodeEventLog({ abi: (ours === "Token" ? tokenEvents : abis) as any, data: l.data, topics: l.topics });
      if (!ours) throw 0;
      events.push({ name: e.eventName, args: Object.fromEntries(Object.entries(e.args ?? {}).map(([k, v]) => [k, label(v)])) });
    } catch { zamaEvents++; }
  }
  const tx = await fork.getTransaction({ hash: r.transactionHash });
  return { month, title, from, gas: Number(r.gasUsed), calldataBytes: (tx.input.length - 2) / 2, block: Number(r.blockNumber), localHash: r.transactionHash, events, zamaEvents };
}

const vault = (await send("vault", deployer, { data: encodeDeployData({ ...Vault, args: [CUSDC, operator, sponsor, WITHDRAWAL, MONTHS] }) })).contractAddress!;
const now = (await fork.getBlock()).timestamp;
const cup = (await send("cup", deployer, {
  data: encodeDeployData({ ...Cup, args: [{
    token: CUSDC, vault, charities: members, limits: range(0, 64).map(limitOf), unit: UNIT, seats: 32, rounds: MONTHS,
    roundLength: 30 * 86_400, joinDeadline: now + 86_400n,
  }] }),
})).contractAddress!;
Object.assign(names, Object.fromEntries((
  [[cup, "Evencup"], [vault, "Vault"], [CUSDC, "Token"], [operator, "Operator"], [sponsor, "Sponsor"],
    [members[0], "Clinic"], [members[1], "Food bank"], [members[2], "Refugee project"]] as [Address, string][]
).map(([a, n]) => [a.toLowerCase(), n])));

await call("setSeason", sponsor, vault, Vault.abi, "setSeason", [cup]);
const fund = async (from: Address, to: Address, amount: bigint) => {
  await call("mint", from, USDC, erc20, "mint", [from, amount]);
  await call("approve", from, USDC, erc20, "approve", [to, amount]);
};
await fund(sponsor, vault, BigInt(MONTHS) * WITHDRAWAL);
await call("float", sponsor, vault, Vault.abi, "payFloat");
for (const m of members) {
  await fund(m, cup, 96n * UNIT);
  await call("join", m, cup, Cup.abi, "join");
}

const sdk = await sdkFor(members[0], members.length);
const read = (functionName: string, args: any[]) => fork.readContract({ address: cup, abi: Cup.abi, functionName, args }) as Promise<any>;
const months = [], record = [];
for (const { month, asked, lists, answers, salt, commitment } of plans) {
  // The lists do not depend on each other, so they are encrypted side by side and sent in order.
  const sealed = await Promise.all(members.map((m, i) => encryptList(sdk, cup, m, mask(lists[i]))));
  const ownFirstHandle: Hex = sealed[0].ticks[0];
  for (const [i, m] of members.entries()) {
    const { ticks, proof } = sealed[i];
    record.push(await entry(month, "Send list", names[m.toLowerCase()], await call("submit", m, cup, Cup.abi, "submit", [ticks, proof])));
  }
  if (month === 1) await call("open", deployer, cup, Cup.abi, "open");
  await test.increaseTime({ seconds: 30 * 86_400 + 1 });
  await test.mine({ blocks: 1 });
  record.push(await entry(month, "Close month", "Anyone", await call("close", deployer, cup, Cup.abi, "closeRound")));
  record.push(await entry(month, "Withdraw", "Anyone", await call("withdraw", deployer, vault, Vault.abi, "withdraw")));
  const count = (h: number) => lists.filter((l) => l.includes(h)).length;
  months.push({
    month, asked, clinic: lists[0], sealedAmounts: await read("unitsOf", [month]), acceptedBit: await read("acceptedOf", [members[0]]),
    exampleCiphertext: ownFirstHandle, commitment,
    reveal: { answers, salt, foodBank: lists[1], refugeeProject: lists[2], units: range(0, 64).map((h) => Math.min(count(h), limitOf(h))) },
  });
  console.log(`month ${month} recorded`);
}
record.push(await entry(MONTHS, "Settle", "Anyone", await call("settle", deployer, cup, Cup.abi, "settle")));

writeFileSync(new URL("./recorded-season.json", import.meta.url), JSON.stringify({
  what: "One season recorded on a local fork of BSC testnet: real Zama contracts, real encrypted lists, invented families. Not on the public chain.",
  date: new Date().toISOString(), forkBlock,
  cards: 64, seats: 32, unit: 100, limits: range(0, 64).map(limitOf), withdrawal: 9600, float: 28_800, months, record,
}, null, 1) + "\n");
process.exit(0);
