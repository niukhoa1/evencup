// Makes the page's data from the project's own files:
//   season.json   what the clinic could see in the recorded season
//   answers.json  the answers, which the page loads only after a guess
//   tests.json    the test functions shown next to each rule, copied from the contract tests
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

export function build() {
  const recorded = JSON.parse(read("measure/recorded-season.json"));
  const { breakages, noticed } = JSON.parse(read("contracts/breakages/results.json"));
  return {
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
