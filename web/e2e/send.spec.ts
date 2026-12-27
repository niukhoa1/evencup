// The send page without the network: Zama's part (src/send/seal.ts), the node and the wallet are stand-ins.
// `npm run rehearse` runs the same page with real encryption on a local copy of the chain.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { encodeAbiParameters, encodeErrorResult, encodeEventTopics, parseAbi } from "viem";
import { HOST, NODE, SEAT } from "../e2e.env.ts";
import { ACCESS_LIST } from "../src/send/config.ts";

const ME = "0x00000000000000000000000000000000000000A1", HASH = `0x${"ab".repeat(32)}`, HANDLE = `0x${"cd".repeat(32)}`;
const abi = parseAbi(["event Passed(address indexed visitor, uint8 indexed round)", "event Allowed(address indexed caller, address indexed account, bytes32 handle)", "error WrongPhase()", "error SameListAgain()"]);
const log = (address: string, topics: unknown, data: string, n: number) => ({ address, topics, data, blockNumber: "0x10", blockHash: HASH, transactionHash: HASH, transactionIndex: "0x0", logIndex: `0x${n}`, removed: false });

interface World { balance: bigint; phase: "running" | "ended" | "copied"; receipt: "yes" | "none" | "failed"; counts: boolean; refuse: boolean; wallets: string[]; asked: string[] }

async function open(page: Page, change: Partial<World> = {}) {
  const world: World = { balance: 10n ** 16n, phase: "running", receipt: "yes", counts: true, refuse: false, wallets: ["Test wallet"], asked: [], ...change };
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => { if (![HOST, NODE].includes(new URL(r.url()).origin)) problems.push(`outside request ${r.url()}`); });
  await page.route("**/src/send/seal.ts*", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `export const warm = async () => {};
      export const seal = async (ticks) => { await window.hold; return { ticks: ticks.map((_, i) => "0x" + (i + 1).toString(16).padStart(64, "7")), proof: "0x" + "11".repeat(2246) }; };
      export const open = async (handle) => { if (handle !== "${HANDLE}") throw new Error("not the answer of this list"); return window.counts(); };`,
  }));
  await page.exposeFunction("counts", () => world.counts);
  await page.route(`${NODE}/**`, async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ headers });
    const { id, method } = route.request().postDataJSON();
    const receipt = {
      transactionHash: HASH, transactionIndex: "0x0", blockHash: HASH, blockNumber: "0x10", from: ME, to: SEAT, cumulativeGasUsed: "0xa5dd80", gasUsed: "0xa5dd80",
      effectiveGasPrice: "0x5f5e100", contractAddress: null, logsBloom: "0x", type: "0x0", status: world.receipt === "failed" ? "0x0" : "0x1",
      logs: world.receipt === "failed" ? [] : [
        log(ACCESS_LIST, encodeEventTopics({ abi, eventName: "Allowed", args: { caller: SEAT, account: ME } }), HANDLE, 0),
        log(SEAT, encodeEventTopics({ abi, eventName: "Passed", args: { visitor: ME, round: 1 } }), "0x", 1),
      ],
    };
    const answers: Record<string, unknown> = {
      eth_chainId: "0x61", eth_gasPrice: "0x5f5e100", eth_blockNumber: "0x10", eth_getBalance: `0x${world.balance.toString(16)}`, eth_estimateGas: "0xa5dd80",
      eth_getTransactionReceipt: world.receipt === "none" ? null : receipt, eth_getTransactionByHash: null,
      eth_call: encodeAbiParameters([], []),
    };
    const refusal = method === "eth_call" && world.phase === "ended" ? "WrongPhase" : method === "eth_estimateGas" && world.phase === "copied" ? "SameListAgain" : undefined;
    if (refusal) return route.fulfill({ headers, json: { jsonrpc: "2.0", id, error: { code: 3, message: "execution reverted", data: encodeErrorResult({ abi, errorName: refusal }) } } });
    return route.fulfill({ headers, json: { jsonrpc: "2.0", id, result: answers[method] ?? null } });
  });
  await page.exposeFunction("wallet", (method: string) => {
    world.asked.push(method);
    if (method === "eth_sendTransaction" && world.refuse) return { error: { code: 4001, message: "User rejected the request." } };
    return { ok: { eth_requestAccounts: [ME], eth_accounts: [ME], eth_chainId: "0x61", eth_sendTransaction: HASH }[method] ?? null };
  });
  await page.addInitScript((names) => {
    const provider = { request: async ({ method }: { method: string }) => { const r = await (window as any).wallet(method); if (r.error) throw Object.assign(new Error(r.error.message), r.error); return r.ok; }, on() {}, removeListener() {} };
    window.addEventListener("eip6963:requestProvider", () => names.forEach((name) => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { uuid: name, rdns: name, name, icon: "" }, provider } }))));
  }, world.wallets);
  await page.goto(`${HOST}/send/`);
  return { world, problems };
}
const card = (page: Page, n: number) => page.getByRole("checkbox", { name: `Card ${n}`, exact: true });
const seal = async (page: Page) => {
  await page.getByRole("button", { name: "Seal my list" }).click();
  await expect(page.getByRole("heading", { name: "Your sealed list is ready to send" })).toBeVisible();
};
const accessible = async (page: Page) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity));
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
};

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
  test(`${width}: every step of sending a list is accessible and fits the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { problems } = await open(page);
    await accessible(page);
    await page.getByRole("button", { name: "Tick 20 at random" }).click();
    await expect(page.getByText("20 of 32 seats used").first()).toBeVisible();
    await page.evaluate(() => document.querySelectorAll<HTMLElement>("[role=checkbox][aria-checked=false]").forEach((c) => c.click()));
    await expect(page.getByText("That is 32 more than your seats.")).toBeVisible();
    await accessible(page);
    await page.evaluate(() => { (window as any).hold = new Promise((r) => { (window as any).release = r; }); });
    await page.getByRole("button", { name: "Seal my list" }).click();
    await expect(page.getByRole("heading", { name: "Sealing your list" })).toBeFocused();
    await accessible(page);
    await page.evaluate(() => (window as any).release());
    await expect(page.getByRole("heading", { name: "Your sealed list is ready to send" })).toBeFocused();
    await page.getByText("See what the chain will get").click();
    await accessible(page);
    await page.getByRole("button", { name: "Send with Test wallet" }).click();
    await expect(page.getByRole("heading", { name: "Your list is on the chain" })).toBeFocused();
    await accessible(page);
    await page.getByRole("button", { name: "Open my answer" }).click();
    await expect(page.getByRole("heading", { name: "Your list was accepted" })).toBeFocused();
    await accessible(page);
    expect(problems).toEqual([]);
  });
}

test("a sealed list looks the same whatever was ticked", async ({ page }) => {
  await open(page);
  await card(page, 7).click();
  await seal(page);
  const looks = await page.locator(".cards .card").evaluateAll((all) => new Set(all.map((c) => c.innerHTML.replace(/>\d+</, ">").replace(/--i: ?\d+/, "") + c.className)).size);
  expect(looks).toBe(1);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test("the cards are one stop for the Tab key and the arrows move inside", async ({ page }) => {
  await open(page);
  await card(page, 0).focus();
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Space");
  await expect(card(page, 9)).toBeChecked();
  await page.keyboard.press("End");
  await expect(card(page, 15)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Seal my list" })).toBeFocused();
});

test("no wallet is asked before the visitor chooses to send, and saying no sends nothing", async ({ page }) => {
  const { world } = await open(page, { refuse: true });
  await card(page, 1).click();
  await seal(page);
  expect(world.asked).toEqual([]);
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  await expect(page.getByRole("alert")).toHaveText("You said no in your wallet. Nothing was sent.");
  world.refuse = false;
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  await expect(page.getByRole("heading", { name: "Your list is on the chain" })).toBeVisible();
});

test("without a wallet the page still seals and asks the contract, then says what is needed", async ({ page }) => {
  await open(page, { wallets: [] });
  await card(page, 1).click();
  await seal(page);
  await expect(page.getByText("open this page in a browser with a wallet such as MetaMask")).toBeVisible();
});

test("an empty wallet is told how much it needs before it is asked to sign", async ({ page }) => {
  const { world } = await open(page, { balance: 0n });
  await card(page, 1).click();
  await seal(page);
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  await expect(page.getByRole("alert")).toContainText("The fee is up to 0.0013 test BNB and this wallet holds 0.");
  expect(world.asked).not.toContain("eth_sendTransaction");
});

test("a finished season, a failed transaction and a list that is too long are said plainly", async ({ page }) => {
  const { world } = await open(page, { phase: "ended", counts: false });
  await card(page, 1).click();
  await page.getByRole("button", { name: "Seal my list" }).click();
  await expect(page.getByRole("alert")).toHaveText("This practice season has ended, so the contract takes no more lists.");
  world.phase = "running"; world.receipt = "failed";
  await seal(page);
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  await expect(page.getByRole("alert")).toContainText("The transaction failed on the chain");
  world.receipt = "yes";
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  await page.getByRole("button", { name: "Open my answer" }).click();
  await expect(page.getByRole("heading", { name: "Your list was not accepted" })).toBeVisible();
  await page.getByRole("button", { name: "Make another list" }).click();
  await expect(card(page, 1)).toBeChecked();
});

test("a list that the contract already has is explained, and a new one can be sealed", async ({ page }) => {
  const { world } = await open(page, { phase: "copied" });
  await card(page, 1).click();
  await seal(page);
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  await expect(page.getByRole("alert")).toContainText("Seal your list again");
  expect(world.asked).not.toContain("eth_sendTransaction");
  await page.getByRole("button", { name: "Change my list" }).click();
  await expect(card(page, 1)).toBeChecked();
});

test("a transaction that never arrives does not lock the page", async ({ page }) => {
  await page.clock.install();
  await open(page, { receipt: "none" });
  await card(page, 1).click();
  await seal(page);
  await page.getByRole("button", { name: "Send with Test wallet" }).click();
  const waiting = page.getByRole("heading", { name: "Waiting for the network" });
  await expect(waiting).toBeVisible();
  await page.clock.fastForward(95_000);
  await expect(page.getByRole("alert")).toContainText("The list may still arrive");
  await page.getByRole("button", { name: "Look again" }).click();
  await expect(waiting).toBeFocused();
  await page.clock.fastForward(95_000);
  await page.getByRole("button", { name: "Make a new list" }).click();
  await expect(page.getByRole("heading", { name: "Choose your families" })).toBeFocused();
});

test("no link of the menu is cut off where all of them are shown", async ({ page }) => {
  for (const width of [641, 700, 753, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(HOST);
    const right = await page.locator(".nav nav a:visible").last().evaluate((a) => a.getBoundingClientRect().right);
    expect(right).toBeLessThanOrEqual(width);
  }
});
