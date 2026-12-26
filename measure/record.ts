// Records one season of three months on a local fork of BSC testnet, for the "Can you tell who helped?" page.
//
// The clinic helps 20 families a month. For 12 of them a random coin decides whether another charity helps too. All
// three months are drawn and hashed before the first list is encrypted. The page shows the hash before the player
// guesses, and keeps the answers in a separate file.
//
//   npm run fork     (in one terminal)
//   npm run record   (in another)
import { writeFileSync } from "node:fs";
import { encodeDeployData, type Address, type Hex, type TransactionReceipt } from "viem";
import {
  CUSDC, Cup, UNIT, USDC, Vault, WITHDRAWAL, call, charities, deployer, encryptList, erc20, fork, forkBlock, operator, sdkFor, send,
  sponsor, test,
} from "./harness.ts";
import { limitOf, mask, plan, range, readEvents, unitsFor } from "./draw.ts";

const MONTHS = 3;
const members = charities.slice(0, 3);
const plans = Array.from({ length: MONTHS }, (_, i) => plan(i + 1));

const names: Record<string, string> = {};
/** The public part of a transaction. Events of Zama's own contracts are only counted. */
async function entry(month: number, title: string, from: string, r: TransactionReceipt) {
  const tx = await fork.getTransaction({ hash: r.transactionHash });
  return { month, title, from, gas: Number(r.gasUsed), calldataBytes: (tx.input.length - 2) / 2, block: Number(r.blockNumber), localHash: r.transactionHash, ...readEvents(r.logs as any, names) };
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
  months.push({
    month, asked, clinic: lists[0], sealedAmounts: await read("unitsOf", [month]), acceptedBit: await read("acceptedOf", [members[0]]),
    exampleCiphertext: ownFirstHandle, commitment,
    reveal: { answers, salt, foodBank: lists[1], refugeeProject: lists[2], units: unitsFor(lists) },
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
