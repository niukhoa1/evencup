// Makes the page's data from the project's own files:
//   season.json   what the clinic could see in the recorded season
//   answers.json  the answers, which the page loads only after a guess
//   tests.json    the test functions shown next to each rule, copied from the contract tests
//   live.json     the season that ran on the public testnet
//   record.json   the same season for the live data page: who took part, the opened amounts and every transaction
//   broken.json   the ways in which the contracts were broken on purpose, and how many a test noticed
import { readFileSync, writeFileSync } from "node:fs";
import { rules } from "../src/content/evidence.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

/** A whole test function, or its first line and last statements when it is long. */
export function excerpt(source: string, name: string): string {
  const start = source.indexOf(`    function ${name}(`);
  const end = source.indexOf("\n    }\n", start);
  if (start < 0 || end < 0) throw new Error(`${name} not found`);
  const lines = source.slice(start, end + 6).split("\n").map((l) => l.replace(/^ {4}/, ""));
  return (lines.length <= 16 ? lines : [lines[0], "    // …", ...lines.slice(-4)]).join("\n");
}

/** Only the named fields. A field that is new in the recording is not published until it is added here. */
const only = (o: any, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const SEASON = ["what", "date", "forkBlock", "cards", "seats", "unit", "limits", "withdrawal", "float"];
const MONTH = ["month", "asked", "clinic", "sealedAmounts", "acceptedBit", "exampleCiphertext", "commitment"];
const ENTRY = ["month", "title", "from", "gas", "calldataBytes", "block", "localHash", "events", "zamaEvents"];

const s = JSON.parse(read("measure/live-season.json"));
/** The transaction in which the public amount arrived. Sometimes a stranger sent it. */
const payment = (key: string) => s.payouts[key].hash ?? s.transactions.find((t: any) => t.key === key && !t.failed).hash;
/** The record uses the contracts' words, the page its own. */
const words = (title: string) => title.replace(/^Round /, "Month ").replace("pay the operator", "payment to the payout operator").replace(": withdraw", ": ask for the withdrawal")
    .replace("Tie vault to season", "Connect vault and season").replace("Mint test dollars for the float", "Sponsor: mint test dollars").replace("Approve float", "Sponsor: approve").replace("Pay float", "Sponsor: pay the advance").replace("Refund 1", "Sponsor gets the advance back");
const arrivedIn = (t: any) => t.failed && { arrivedIn: payment(t.key.split(" ")[0]) };

/** What the home page says about the public season. The unit amounts are open because the families are invented. */
function live() {
  return {
    date: s.date.slice(0, 10), minutes: s.roundSeconds / 60, fee: Number(s.totalFee).toFixed(4),
    season: s.addresses.season, vault: s.addresses.vault, refunded: Number(s.payouts["refund-0"].amount) / 1e6,
    months: s.rounds.map((r: any) => ({
      month: r.month, payment: payment(`paid-${r.month}`), withdrawn: Number(s.payouts[`paid-${r.month}`].amount) / 1e6,
      families: r.opened.units.filter(Boolean).length, paid: r.opened.units.reduce((a: number, b: number) => a + b, 0) * 100,
      accepted: r.opened.accepted.filter(Boolean).length, denied: r.opened.deniedByAccessList,
    })),
    transactions: s.transactions.map((t: any) => ({ title: words(t.title), hash: t.hash, ...arrivedIn(t) })),
  };
}

/** What the live data page needs to ask the chain about the same season, and to compare the answers with. */
function record() {
  return {
    ...only(s.addresses, ["operator", "sponsor", "charities"]),
    units: s.rounds.map((r: any) => r.opened.units),
    transactions: s.transactions.map((t: any) => ({ title: words(t.title), who: t.from, block: t.block, gas: t.gas, feeWei: t.feeWei, hash: t.hash, ...arrivedIn(t) })),
  };
}

export function build() {
  const recorded = JSON.parse(read("measure/recorded-season.json"));
  const { breakages, noticed } = JSON.parse(read("contracts/breakages/results.json"));
  return {
    live: live(),
    record: record(),
    broken: { breakages, noticed, what: JSON.parse(read("contracts/breakages/breakages.json")).map((b: any) => b.what) },
    season: {
      ...only(recorded, SEASON),
      months: recorded.months.map((m: any) => only(m, MONTH)),
      record: recorded.record.map((r: any) => only(r, ENTRY)),
    },
    answers: recorded.months.map((m: any) => ({ month: m.month, ...m.reveal })),
    tests: Object.fromEntries(rules.map((r) => [r.tests[0], excerpt(read(`contracts/test/${r.file}`), r.tests[0])])),
  };
}

if (import.meta.main) {
  for (const [name, value] of Object.entries(build())) {
    writeFileSync(new URL(`../src/data/${name}.json`, import.meta.url), JSON.stringify(value) + "\n");
  }
}
