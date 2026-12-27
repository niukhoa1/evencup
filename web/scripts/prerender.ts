// Writes the first view into every page of dist, so it can be read before and without its script.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const { pages } = await import(pathToFileURL(resolve("dist-server/entry-server.js")).href);
const slot = "<!--app-->";
for (const [name, view] of Object.entries<string>(pages())) {
  const page = readFileSync(`dist/${name}`, "utf8");
  if (page.split(slot).length !== 2) throw new Error(`${name} needs exactly one place for the app`);
  writeFileSync(`dist/${name}`, page.replace(slot, () => view));
}
rmSync("dist-server", { recursive: true });
