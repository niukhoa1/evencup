// Checks the documents against the repository: node docs/check.mjs
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { read as drawing, render } from "./diagrams/draw.mjs";

const root = fileURLToPath(new URL("..", import.meta.url)), wrong = [];
const read = (path) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");
const pages = ["README.md", ...readdirSync(join(root, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`)];

// Links, headings and images. GitHub makes the anchor of a heading from its words.
const prose = (path) => read(path).replace(/^```.*?^```/gms, "");
const anchors = (path) => [...prose(path).matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-"));
let links = 0;
for (const page of pages) for (const [, a, b] of prose(page).matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)) {
  const link = a ?? b;
  if (/^https?:/.test(link)) continue;
  links++;
  const [file, anchor] = link.split("#"), target = file ? normalize(join(dirname(page), file)) : page;
  if (!existsSync(join(root, target))) wrong.push(`${page}: ${link} does not exist`);
  else if (anchor && !anchors(target).includes(anchor)) wrong.push(`${page}: ${link} has no such heading`);
}
// The site links to this heading.
if (!anchors("README.md").includes("one-season-on-the-public-testnet")) wrong.push("README.md: the site needs the heading \"One season on the public testnet\"");

// The pictures are the ones that draw.mjs makes, and each is shown somewhere.
const made = render();
for (const [name, svg] of Object.entries(made)) {
  if (!existsSync(join(root, "docs/diagrams", name)) || drawing(name) !== svg) wrong.push(`${name} is out of date: node docs/diagrams/draw.mjs`);
  if (!pages.some((p) => read(p).includes(`diagrams/${name}`))) wrong.push(`${name} is not used`);
}
for (const f of readdirSync(join(root, "docs/diagrams"))) if (f.endsWith(".svg") && !made[f]) wrong.push(`${f} is not drawn by draw.mjs`);

// CONTRACTS.md names every function that can be called, every error and every event.
const source = read("contracts/src/Evencup.sol") + read("contracts/src/PayoutVault.sol") + read("contracts/src/PracticeSeat.sol"), reference = read("docs/CONTRACTS.md");
const names = new Set([
  ...[...source.matchAll(/function (\w+)\([^{;]*?\b(?:external|public)\b[^{;]*\{/g)].map((m) => m[1]),
  ...[...source.matchAll(/^ {4}(?:error|event) (\w+)\(/gm)].map((m) => m[1]),
  ...[...source.matchAll(/^ {4}[^\n=]*? public (?:immutable )?(\w+);/gm)].map((m) => m[1]),
]);
for (const n of names) if (!new RegExp(`\\b${n}\\b`).test(reference)) wrong.push(`docs/CONTRACTS.md does not mention ${n}`);
// Function names in the drawings are real.
const words = [...read("docs/diagrams/draw.mjs").matchAll(/"[^"\n]*"/g)].flatMap(([s]) => [...s.matchAll(/`(\w+)(?:\([^)`]*\))?`/g)].map((m) => m[1]));
for (const code of new Set(words)) if (!names.has(code) && !["unwrap", "min"].includes(code)) wrong.push(`draw.mjs: there is no ${code} in the contracts`);

// Counts.
const tests = ["Evencup", "WhatACharitySees", "PracticeSeat"].reduce((n, f) => n + read(`contracts/test/${f}.t.sol`).match(/function test/g).length, 0), broken = JSON.parse(read("contracts/breakages/results.json"));
for (const [page, words] of [["README.md", `${tests} contract tests, and ${broken.breakages} deliberate breakages`], ["docs/DEVELOPMENT.md", `all ${tests} tests`], ["docs/diagrams/draw.mjs", `"${tests} tests"`], ["docs/diagrams/draw.mjs", `${broken.noticed} of ${broken.breakages} noticed`]]) if (!read(page).includes(words)) wrong.push(`${page} should say "${words}"`);

console.log(wrong.length ? wrong.join("\n") : `${pages.length} documents, ${links} links, ${Object.keys(made).length} diagrams and ${names.size} names are in order`);
process.exit(wrong.length ? 1 : 0);
