// The live data page without the network: the public nodes are stand-ins that answer like the real contracts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, encodeFunctionResult, multicall3Abi, parseAbi, type Hex } from "viem";
import practice from "../src/data/practice.json" with { type: "json" };
import { ACCESS_LIST } from "../src/send/config.ts";
import live from "../src/data/live.json" with { type: "json" };
import record from "../src/data/record.json" with { type: "json" };

const abi = parseAbi([
  "function unitsOf(uint8 round) view returns (bytes32[])", "function closedRounds() view returns (uint8)", "function rounds() view returns (uint8)", "function nextCloseAt() view returns (uint64)",
  "function withdrawals() view returns (uint8)", "function withdrawal() view returns (uint64)", "function getBlockNumber() view returns (uint256)",
  "function persistAllowed(bytes32 handle, address account) view returns (bool)", "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
]);
const address: Record<string, string> = { Clinic: record.charities[0], "Food bank": record.charities[1], "Refugee project": record.charities[2], Sponsor: record.sponsor };
const sealed = (month: number, card: number) => `0x${((month * 64 + card + 1) * 7919).toString(16).padStart(64, "0")}` as Hex;
const NODES = /publicnode\.com|bnbchain\.org/;

interface World { down: RegExp | null; leak: Hex | null; closesIn: number; gasOff: number; block: number; asked: string[]; forgets: RegExp | null; hold: Promise<void> | null }

async function open(page: Page, change: Partial<World> = {}) {
  const world: World = { down: null, leak: null, closesIn: 3 * 86_400 + 7_200, gasOff: 0, block: 151_000_000, asked: [], forgets: null, hold: null, ...change };
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => { if (new URL(r.url()).host !== "127.0.0.1:4173" && !NODES.test(r.url())) problems.push(`outside request ${r.url()}`); });
  // A question to the wrong contract fails, as it would on the chain.
  const home: Record<string, string | undefined> = { unitsOf: live.season, withdrawals: live.vault, withdrawal: live.vault, closedRounds: practice?.season, nextCloseAt: practice?.season, persistAllowed: ACCESS_LIST, isAllowedForDecryption: ACCESS_LIST };
  const answer = (target: string, data: Hex): Hex | null => {
    const { functionName, args } = decodeFunctionData({ abi, data }) as any;
    const result: Record<string, () => unknown> = {
      unitsOf: () => Array.from({ length: 64 }, (_, c) => sealed(args[0] - 1, c)), closedRounds: () => 4, rounds: () => 12, nextCloseAt: () => BigInt(Math.floor(Date.now() / 1000) + world.closesIn),
      withdrawals: () => 3, withdrawal: () => 9_600_000_000n, getBlockNumber: () => BigInt(world.block),
      persistAllowed: () => args[1].toLowerCase() === record.operator.toLowerCase() || (args[0] === world.leak && args[1].toLowerCase() === record.charities[0].toLowerCase()), isAllowedForDecryption: () => false,
    };
    if (home[functionName] && home[functionName]!.toLowerCase() !== target.toLowerCase()) return null;
    return encodeFunctionResult({ abi, functionName, result: result[functionName]() } as any);
  };
  const one = (host: string, { id, method, params }: any) => {
    const row = record.transactions.find((t) => t.hash === params?.[0]);
    const result = method === "eth_blockNumber" ? `0x${(world.block + 5).toString(16)}`
      : method === "eth_getTransactionReceipt" && row && !world.forgets?.test(host) ? { transactionHash: row.hash, from: address[row.who].toLowerCase(), status: "arrivedIn" in row ? "0x0" : "0x1", blockNumber: `0x${row.block.toString(16)}`, gasUsed: `0x${(row.gas + world.gasOff).toString(16)}`, effectiveGasPrice: `0x${(BigInt(row.feeWei) / BigInt(row.gas)).toString(16)}` }
      : method === "eth_call" ? encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: (decodeFunctionData({ abi: multicall3Abi, data: params[0].data }) as any).args[0].map((c: any) => { const said = answer(c.target, c.callData); return { success: !!said, returnData: said ?? "0x" }; }) }) : null;
    return { jsonrpc: "2.0", id, result };
  };
  await page.route(NODES, async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ headers });
    const body = route.request().postDataJSON(), host = new URL(route.request().url()).host;
    world.asked.push(`${host} ${Array.isArray(body) ? `${body.length} x ${body[0].method}` : body.method}`);
    if (world.down?.test(host)) return route.fulfill({ status: 503, headers, body: "" });
    await world.hold;
    return route.fulfill({ headers, json: Array.isArray(body) ? body.map((b) => one(host, b)) : one(host, body) });
  });
  await page.goto("/live/");
  return { world, problems };
}
const row = (page: Page, name: string) => page.locator(".board__grid tbody tr").filter({ has: page.getByRole("rowheader", { name }) });
const answered = (page: Page) => expect(page.getByText(/^Read at block/)).toBeVisible();
const accessible = async (page: Page) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity));
  await page.addStyleTag({ content: ".tag--live::before { animation: none !important; }" });
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
};

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
  test(`live ${width}: every state is accessible and fits the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let go = () => {};
    const { world, problems } = await open(page, { hold: new Promise((r) => { go = r; }) });
    await expect(page.getByText("Asking 1,152 questions…")).toBeVisible();
    await accessible(page);
    go();
    await answered(page);
    await accessible(page);
    await page.getByRole("button", { name: "Check all 39 on the chain" }).click();
    await expect(page.getByText("39 of 39 match the chain")).toBeVisible();
    await page.getByRole("button", { name: "Show all 39" }).click();
    await accessible(page);
    world.down = /./;
    await page.getByRole("button", { name: "Read again" }).click();
    await expect(page.locator(".board__state")).toContainText("No new answer. Still block 151,000,000");
    await expect(page.locator(".board .tag")).toBeHidden();
    await accessible(page);
    expect(problems).toEqual([]);
  });
}

for (const [width, height] of [[390, 844], [1440, 900]]) test(`live ${width}: nothing moves when the answers arrive`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  let go = () => {};
  await open(page, { hold: new Promise((r) => { go = r; }) });
  await expect(page.getByText("Asking 1,152 questions…")).toBeVisible();
  await page.evaluate(() => document.fonts.ready); // page.spec.ts looks at the fonts
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const what: string[] = (window as any).shifts = [];
    new PerformanceObserver((list) => { for (const e of list.getEntries() as any[]) if (e.value > 0.0005) what.push(`${e.value.toFixed(4)} ${e.sources.map((s: any) => s.node?.className || s.node?.nodeName)}`); }).observe({ type: "layout-shift" });
  });
  go();
  await answered(page);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => (window as any).shifts)).toEqual([]);
});

test("the board shows what the chain says, also when it is not what we expect", async ({ page }) => {
  const { world } = await open(page);
  await answered(page);
  for (const name of ["Clinic", "Food bank", "Refugee project", "Sponsor", "Everyone"]) await expect(row(page, name).locator(".board__count")).toHaveText("0 of 192");
  await expect(row(page, "Payout operator").locator(".board__count")).toHaveText("192 of 192");
  // Two requests are enough for all 1,152 questions. The practice season is a third.
  expect(world.asked.filter((a) => a.endsWith("eth_call"))).toHaveLength(practice ? 3 : 2);
  world.leak = sealed(1, 9);
  world.block += 100;
  await page.getByRole("button", { name: "Read again" }).click();
  await expect(row(page, "Clinic").locator(".board__count")).toHaveText("1 of 192");
  await expect(page.getByText(/^Read at block 151,000,100/)).toBeVisible();
  // The one square that opened is card 9 of month 2, and no other.
  const drawn = (month: number) => row(page, "Clinic").locator(`[data-month='${month}'][data-columns='32'] .cells__open`);
  await expect(drawn(1)).toHaveAttribute("d", "M90 0h8v8h-8z");
  for (const month of [0, 2]) await expect(drawn(month)).toHaveAttribute("d", "");
  await page.getByLabel("Month", { exact: true }).selectOption("2");
  await page.getByLabel("Card", { exact: true }).selectOption("9");
  await expect(page.locator(".board__one")).toContainText("Clinic, Payout operator");
  await expect(page.locator(".board__one")).toContainText(sealed(1, 9));
});

test("pointing at a cell picks that amount for all six readers", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await answered(page);
  const box = (await row(page, "Sponsor").locator("[data-month='2'][data-columns='32'] > svg").first().boundingBox())!;
  await page.mouse.move(box.x + box.width * (5.4 / 32), box.y + box.height * 0.75);
  await expect(page.getByLabel("Month", { exact: true })).toHaveValue("2");
  await expect(page.getByLabel("Card", { exact: true })).toHaveValue("37");
  await expect(page.locator(".cells__of--32 .cells__pick")).toHaveCount(6);
  const value = page.locator(".board__value dd");
  await expect(value).toHaveText(sealed(2, 37));
  // A click keeps it while the mouse travels to the value, and a second click lets go.
  const spot = [box.x + box.width * (5.4 / 32), box.y + box.height * 0.75] as const, end = (await value.boundingBox())!;
  await page.mouse.click(...spot);
  await page.mouse.move(end.x + 40, end.y + 10, { steps: 12 });
  await expect(value).toHaveText(sealed(2, 37));
  await page.mouse.click(...spot);
  await page.mouse.move(box.x + 2, box.y + 2);
  await expect(value).toHaveText(sealed(2, 0));
});

test("another node answers when the usual one is down", async ({ page }) => {
  await open(page, { down: /publicnode/ });
  await answered(page);
  await expect(row(page, "Payout operator").locator(".board__count")).toHaveText("192 of 192");
  await expect(page.locator(".now__head")).toContainText("151,000,005");
});

test("a node that has forgotten the receipts is not taken for a difference", async ({ page }) => {
  await open(page, { forgets: /prebsc-1/ });
  await page.getByRole("button", { name: /Check all/ }).click();
  await expect(page.getByText("39 of 39 match the chain")).toBeVisible();
});

test("when no node answers, the page says so and can ask again", async ({ page }) => {
  const { world } = await open(page, { down: /./ });
  await expect(page.locator(".board__state")).toHaveText("The public nodes did not answer.");
  await expect(row(page, "Payout operator").locator(".board__count")).toHaveText("… of 192");
  await page.getByRole("button", { name: /Check all/ }).click();
  await expect(page.locator(".ledger__bar")).toContainText("The public nodes did not answer.");
  world.down = null;
  await page.getByRole("button", { name: "Try again" }).click();
  await answered(page);
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText("39 of 39 match the chain")).toBeVisible();
});

test("a transaction that differs from the chain is shown as different", async ({ page }) => {
  await open(page, { gasOff: 1 });
  await page.getByRole("button", { name: /Check all/ }).click();
  await expect(page.getByText("0 of 39 match the chain")).toBeVisible();
  await expect(page.getByRole("cell", { name: "different" })).toHaveCount(10);
});

test("the table sorts, filters and opens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const steps = page.locator(".txs tbody th");
  await expect(steps).toHaveCount(10);
  await expect(steps.first()).toContainText("Month 3: close");
  await page.getByRole("button", { name: "Block" }).click();
  await expect(steps.first()).toContainText("Gas for the clinic");
  await expect(page.getByRole("columnheader", { name: "Block" })).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("button", { name: "Block" }).click();
  await expect(steps.first()).toContainText("a stranger had already done it");
  await page.getByLabel("Sent by", { exact: true }).selectOption("Clinic");
  await expect(steps).toHaveCount(record.transactions.filter((t) => t.who === "Clinic").length);
  await page.getByLabel("Sent by", { exact: true }).selectOption("All senders");
  await page.getByRole("button", { name: "Show all 39" }).click();
  await expect(steps).toHaveCount(39);
});

if (practice) for (const [name, closesIn, text] of [["counts down", 3 * 86_400 + 7_200, /3 d [12] h/], ["says when anyone can close it", -60, /^Now$/]] as const) {
  test(`the practice month ${name}`, async ({ page }) => {
    await open(page, { closesIn });
    await expect(page.locator(".now__facts")).toContainText("Month 5 of 12");
    await expect(page.locator(".now__facts dd").filter({ hasText: text })).toBeVisible();
  });
}

test("the home page leads to it", async ({ page }) => {
  await open(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "See who can open the amounts" })).toHaveAttribute("href", "./live/");
  await page.getByRole("link", { name: "Open the live data" }).click();
  await expect(page.getByRole("heading", { name: "Ask the chain who can open an amount" })).toBeVisible();
  await answered(page);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the records can still be read", async ({ page }) => {
    await page.goto("/live/");
    await expect(page.getByRole("heading", { name: "Everyone sees the same sum every month" })).toBeVisible();
    await expect(page.getByText("11,808,699").first()).toBeVisible();
  });
});
