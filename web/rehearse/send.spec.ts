import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createPublicClient, createTestClient, createWalletClient, decodeFunctionData, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const env = Object.fromEntries(readFileSync(".env.rehearsal", "utf8").trim().split("\n").map((l) => l.trim().split("=")));
const FORK = env.VITE_RPC, season = env.VITE_SEASON as Address, seat = env.VITE_SEAT as Address;
if (new URL(FORK).hostname !== "127.0.0.1") throw new Error("this test only runs against a local copy of the chain");
const pub = createPublicClient({ chain: bscTestnet, transport: http(FORK) });
const node = createTestClient({ chain: bscTestnet, mode: "anvil", transport: http(FORK) });
const acl = parseAbi(["function persistAllowed(bytes32 handle, address account) view returns (bool)"]);
const abi = parseAbi(["function answerOf(address visitor) view returns (bytes32)", "function acceptedOf(address charity) view returns (bytes32)",
  "function send(bytes32[] ticks, bytes proof)", "error SameListAgain()", "error OtherOrder()"]);

/** A wallet that announces itself like a browser extension does. Its key is made for this run and only holds local money. */
async function wallet(page: Page) {
  const account = privateKeyToAccount(generatePrivateKey());
  const asks: string[] = [];
  const mood = { chain: 97, refuse: false };
  await node.setBalance({ address: account.address, value: 10n ** 17n });
  const signer = createWalletClient({ chain: bscTestnet, transport: http(FORK), account });
  await page.exposeFunction("ask", async (method: string, params: any[]) => {
    asks.push(method);
    try {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return { ok: [account.address] };
      if (method === "eth_chainId") return { ok: `0x${mood.chain.toString(16)}` };
      if (method === "wallet_switchEthereumChain") { mood.chain = Number(params[0].chainId); return { ok: null }; }
      if (method === "eth_sendTransaction") {
        if (mood.refuse) return { error: { code: 4001, message: "User rejected the request." } };
        return { ok: await signer.sendTransaction({ to: params[0].to, data: params[0].data, gas: BigInt(params[0].gas) }) };
      }
      return { ok: await pub.request({ method, params } as any) };
    } catch (e: any) { return { error: { code: -32000, message: String(e.shortMessage ?? e.message) } }; }
  });
  await page.addInitScript(() => {
    const provider = { request: async ({ method, params }: any) => { const r = await (window as any).ask(method, params ?? []); if (r.error) throw Object.assign(new Error(r.error.message), r.error); return r.ok; }, on() {}, removeListener() {} };
    const tell = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { uuid: "1", rdns: "test.wallet", name: "Test wallet", icon: "" }, provider } }));
    window.addEventListener("eip6963:requestProvider", tell); tell();
  });
  return { account, asks, mood };
}

test("tick, seal, ask the contract, refuse once, send, and the answer belongs to the sender", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  const w = await wallet(page);
  w.mood.chain = 1; w.mood.refuse = true;
  const shot = (name: string) => page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });

  await page.goto("/send/");
  await shot("1-start");
  for (const card of [3, 9, 20, 41]) await page.getByRole("checkbox", { name: `Card ${card}`, exact: true }).click();
  await expect(page.getByText("4 of 32 seats used").first()).toBeVisible();
  await page.getByRole("button", { name: "Tick 20 at random" }).click();
  await shot("2-ticked");
  const began = Date.now();
  await page.getByRole("button", { name: "Seal my list" }).click();
  await shot("3-sealing");
  await expect(page.getByRole("heading", { name: "Your sealed list is ready to send" })).toBeVisible({ timeout: 150_000 });
  console.log(`sealed and checked in ${((Date.now() - began) / 1000).toFixed(1)} s`);
  expect(w.asks).toEqual([]); // no wallet up to here
  await page.getByText("See what the chain will get").click();
  await shot("4-sealed");

  const button = page.getByRole("button", { name: "Send with Test wallet" });
  await button.click();
  await expect(page.getByRole("alert")).toHaveText("You said no in your wallet. Nothing was sent.", { timeout: 60_000 });
  expect(w.mood.chain).toBe(97); // it asked the wallet to change to the testnet first
  await shot("5-refused");
  w.mood.refuse = false;
  await button.click();
  await expect(page.getByRole("heading", { name: "Your list is on the chain" })).toBeVisible({ timeout: 60_000 });
  await shot("6-sent");

  const visitor = getAddress(w.account.address);
  const handle = await pub.readContract({ address: seat, abi, functionName: "answerOf", args: [visitor] });
  expect(handle).toBe(await pub.readContract({ address: season, abi, functionName: "acceptedOf", args: [seat] }));
  const { bscTestnet: zama } = await import("@zama-fhe/sdk/chains");
  const may = (who: Address) => pub.readContract({ address: zama.aclContractAddress as Address, abi: acl, functionName: "persistAllowed", args: [handle as Hex, who] });
  expect(await may(visitor)).toBe(true);
  expect(await may("0x000000000000000000000000000000000000dEaD")).toBe(false);
  expect(problems).toEqual([]);

  // Another visitor takes this list from the chain and tries to question it, one sealed answer at a time.
  const sent = await pub.getTransaction({ hash: (await page.getByRole("link", { name: /^0x/ }).getAttribute("href"))!.split("/").pop() as Hex });
  const { args: [ticks, proof] } = decodeFunctionData({ abi, data: sent.input }) as { args: [Hex[], Hex] };
  const ask = (list: Hex[]) => pub.simulateContract({ address: seat, abi, functionName: "send", args: [list, proof], account: "0x000000000000000000000000000000000000dEaD" });
  const placed = (handle: Hex, h: number) => `${handle.slice(0, 44)}${h.toString(16).padStart(2, "0")}${handle.slice(46)}` as Hex;
  await expect(ask(ticks)).rejects.toThrow("SameListAgain");
  await expect(ask(ticks.map((_, h) => ticks[h < 33 ? 7 : 0]))).rejects.toThrow("OtherOrder");
  await expect(ask(ticks.map((t, h) => placed(h < 33 ? ticks[7] : t, h)))).rejects.toThrow(/reverted/); // Zama's check of the proof
});
