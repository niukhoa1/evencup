// Breaks a copy of the contracts in 25 ways, one at a time, and checks that a test notices each of them.
//
//   node breakages/run.mjs        two at a time, some minutes
//   node breakages/run.mjs 4      four at a time
//
// The real folders are only read. The result is written to breakages/results.json.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const contracts = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(contracts, path), "utf8").replaceAll("\r\n", "\n");

/** A hash of everything the result depends on: contracts, tests and the list of breakages. */
export function sourcesHash() {
  const files = ["src", "test"].flatMap((dir) => readdirSync(join(contracts, dir), { recursive: true })
    .map((f) => `${dir}/${f.replaceAll("\\", "/")}`).filter((f) => f.endsWith(".sol")));
  const hash = createHash("sha256");
  for (const f of [...files.sort(), "breakages/breakages.json"]) hash.update(`${f}\n${read(f)}\n`);
  return hash.digest("hex");
}

const LINKS = ["lib", "node_modules"];
const copies = new Set();
function makeCopy() {
  const copy = mkdtempSync(join(tmpdir(), "evencup-break-"));
  copies.add(copy);
  for (const name of ["src", "test", "foundry.toml"]) cpSync(join(contracts, name), join(copy, name), { recursive: true });
  for (const name of LINKS) symlinkSync(join(contracts, name), join(copy, name), "junction");
  return copy;
}
/** Removes the links first, so that the real folders are never touched. */
function removeCopies() {
  for (const copy of copies) {
    for (const name of LINKS) if (existsSync(join(copy, name))) unlinkSync(join(copy, name));
    rmSync(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    copies.delete(copy);
  }
}

const forge = (cwd, tests) => new Promise((done) => {
  execFile("forge", ["test", "--match-test", `^(${tests.join("|")})\\(`, "--fuzz-runs", "2"],
    { cwd, env: { ...process.env, FOUNDRY_PROFILE: "dev" }, maxBuffer: 1 << 26 }, (_, out) => done(out));
});

async function main() {
  const atOnce = Number(process.argv[2] ?? 2);
  if (!Number.isInteger(atOnce) || atOnce < 1) throw new Error("How many at a time? Give a whole number from 1.");
  const breakages = JSON.parse(read("breakages/breakages.json"));
  for (const b of breakages) if (read(b.file).split(b.find).length !== 2) throw new Error(`${b.what}: the line to break was not found once`);
  const sources = sourcesHash();

  // A test that already fails would "notice" anything. So they all have to pass on the unbroken contracts first.
  const names = [...new Set(breakages.map((b) => b.noticedBy))];
  const first = makeCopy();
  const unbroken = await forge(first, names);
  for (const n of names) if (!unbroken.includes(`[PASS] ${n}(`)) throw new Error(`${n} does not pass on the unbroken contracts\n${unbroken.slice(-1500)}`);
  console.log(`the ${names.length} tests pass on the unbroken contracts`);

  const noticed = Array(breakages.length).fill(undefined);
  const queue = [...breakages.entries()];
  const worker = async (copy) => {
    for (let next; (next = queue.shift()); ) {
      const [i, b] = next;
      const source = read(b.file);
      writeFileSync(join(copy, b.file), source.replace(b.find, () => b.replace));
      const out = await forge(copy, [b.noticedBy]);
      writeFileSync(join(copy, b.file), source);
      noticed[i] = new RegExp(`\\[FAIL.*\\] ${b.noticedBy}\\(`).test(out);
      console.log(`${noticed[i] ? "noticed" : "MISSED "}  ${String(i + 1).padStart(2)}  ${b.what}  (${b.noticedBy})`);
      if (!noticed[i]) console.log(out.slice(-600));
    }
  };
  await Promise.all(Array.from({ length: atOnce }, (_, i) => worker(i ? makeCopy() : first)));

  const count = noticed.filter(Boolean).length;
  writeFileSync(new URL("./results.json", import.meta.url),
    JSON.stringify({ date: new Date().toISOString(), sources, breakages: breakages.length, noticed: count }, null, 2) + "\n");
  console.log(`${count} of ${breakages.length} noticed`);
  return count === breakages.length ? 0 : 1;
}

if (import.meta.main) {
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { removeCopies(); process.exit(130); });
  let code = 1;
  try { code = await main(); } catch (e) { console.error(e.message); } finally { removeCopies(); }
  process.exit(code);
}
