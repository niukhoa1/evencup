// Writes the first view into dist/index.html, so the page can be read before and without its script.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const { render } = await import(pathToFileURL(resolve("dist-server/entry-server.js")).href);
const page = readFileSync("dist/index.html", "utf8");
const slot = "<!--app-->";
if (page.split(slot).length !== 2) throw new Error("index.html needs exactly one place for the app");
writeFileSync("dist/index.html", page.replace(slot, () => render()));
rmSync("dist-server", { recursive: true });
