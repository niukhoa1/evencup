// Opens the practice season: a season of twelve months in which every seat is a PracticeSeat, so that any wallet can
// send a sealed list from the site. We send the lists of the other two charities. The cards are examples.
//
//   npm run practice -- --rehearse                  on a local fork, with one of Anvil's public test accounts
//   npm run practice -- --wallet 0x...              on the public BSC testnet; asks for the key file's password and a yes
//
// It can be stopped and started again: every transaction is written down before it is sent, so nothing is sent twice.
import { randomInt } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";
import {
  createPublicClient, createTestClient, encodeDeployData, encodeFunctionData, formatEther, getAddress, http, keccak256,
  type Address, type Hex, type LocalAccount,
} from "viem";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { CUSDC, Cup, FORK, LIVE, Seat, TX_GAS_CAP, UNIT, USDC, Vault, WITHDRAWAL, chain, encryptList, erc20, sdkFor } from "./common.ts";
import { limitOf, mask, range } from "./draw.ts";
import { askHidden, openKeystore } from "./keystore.ts";

const ROUNDS = 12, MONTH = 30 * 86_400, FLOAT = WITHDRAWAL * BigInt(ROUNDS), CONTRIBUTION = 32n * UNIT * BigInt(ROUNDS);
const BUDGET_GAS = 120_000_000n, USUAL_PRICE = 100_000_000n, MAX_GAS_PRICE = 1_000_000_000n;
const names = ["clinic", "food bank", "refugee project"];

const flags = process.argv.slice(2), rehearse = flags.includes("--rehearse");
const walletFlag = flags.includes("--wallet") ? flags[flags.indexOf("--wallet") + 1] : undefined;
if (!rehearse && !walletFlag) throw new Error("say which wallet pays: npm run practice -- --wallet 0x...   (or: npm run practice -- --rehearse)");
const pub = createPublicClient({ chain, transport: http(rehearse ? FORK : LIVE, { timeout: 120_000, retryCount: 5 }) });
const node: any = await pub.request({ method: "anvil_nodeInfo" as any }).catch(() => null);
if (rehearse && !node?.forkConfig?.forkUrl) throw new Error("start the local fork first: npm run fork");
if (!rehearse && node) throw new Error("this is not the public chain");
if (await pub.getChainId() !== 97) throw new Error("this is not BSC testnet");
const say = (text: string) => console.log(`${new Date().toISOString().slice(11, 19)}  ${text}`);

async function openWallet(): Promise<LocalAccount> {
  if (rehearse) return mnemonicToAccount("test test test test test test test test test test test junk");
  const json = readFileSync(`${homedir()}/.foundry/keystores/evencup-testnet`, "utf8");
  const account = privateKeyToAccount(openKeystore(json, await askHidden('Password of the key file "evencup-testnet": ')));
  if (account.address !== getAddress(walletFlag!)) throw new Error(`the key file belongs to ${account.address}, not to ${walletFlag}`);
  return account;
}
const wallet = await openWallet();
// Nobody has the key of this address, so nobody can open the amounts and work out a visitor's list from them. We know
// the other two lists, so with a real operator we could. A practice season pays no family and needs no operator.
const operator: Address = "0x000000000000000000000000000000000000dEaD";

interface Sent { hash: Hex; raw: Hex; nonce: number; done?: boolean; gas?: number; created?: Address | null }
interface State { wallet: Address; price?: string; lists: number[][]; txs: Record<string, Sent> }
const file = new URL(`./${rehearse ? "practice-rehearsal" : "practice"}-state.json`, import.meta.url);
const save = () => { const tmp = new URL(`${file.href}.tmp`); writeFileSync(tmp, JSON.stringify(state, null, 1), { flush: true }); renameSync(tmp, file); };
const stopAt = (point: string) => { if (rehearse && flags.includes("--stop-at") && flags[flags.indexOf("--stop-at") + 1] === point) { say(`stopped at ${point}`); process.exit(0); } };
const some = (n: number) => { const left = range(0, 64); return range(0, n).map(() => left.splice(randomInt(left.length), 1)[0]).sort((a, b) => a - b); };
// A rehearsal starts anew unless it is told to go on, and can be stopped on purpose to try that: --stop-at list-1:signed
const state: State = (!rehearse || flags.includes("--go-on")) && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { wallet: wallet.address, lists: [some(20), some(24), some(24)], txs: {} };
if (state.wallet !== wallet.address) throw new Error("the saved season belongs to another wallet");

if (rehearse) {
  const test = createTestClient({ chain, mode: "anvil", transport: http(FORK) });
  await test.setBlockGasLimit({ gasLimit: 100_000_000n });
  await test.setCode({ address: wallet.address, bytecode: "0x" }); // Anvil's accounts are public and used on the real testnet
  await test.setBalance({ address: wallet.address, value: 10n ** 17n });
}
const price = async () => {
  if (rehearse) return USUAL_PRICE;
  const p = await pub.getGasPrice();
  if (p > MAX_GAS_PRICE) throw new Error(`gas costs ${p} wei, far more than usual. Try again later; it goes on where it stopped`);
  // All steps need about 50M gas. The budget is for 120M, so twice the agreed price stays inside what was agreed.
  if (state.price && p > 2n * BigInt(state.price)) throw new Error(`gas costs ${p} wei, more than twice what was agreed. Try again later; it goes on where it stopped`);
  return p > USUAL_PRICE ? p : USUAL_PRICE;
};
const asked = await price(), budget = BUDGET_GAS * asked, balance = await pub.getBalance({ address: wallet.address });
say(`wallet ${wallet.address} holds ${formatEther(balance)} tBNB`);
if (!Object.keys(state.txs).length) {
  if (balance < budget) throw new Error(`this needs up to ${formatEther(budget)} tBNB. Nothing was sent`);
  if (!rehearse) {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question(`\nThis sends 19 transactions on the public testnet and uses at most ${formatEther(budget)} tBNB.\nIt takes about five minutes. Type "yes" to start: `);
    ask.close();
    if (answer.trim() !== "yes") { say("nothing was sent"); process.exit(0); }
  }
  state.price = String(asked);
}
save();

async function step(key: string, title: string, make: () => Promise<{ to?: Address; data: Hex }> | { to?: Address; data: Hex }): Promise<Sent> {
  let sent = state.txs[key];
  if (sent?.done) return sent;
  if (!sent) {
    const tx = await make();
    let wanted = 0n;
    for (let n = 1; !wanted; n++) {
      // Public nodes lag behind each other, so the last transaction may not be known everywhere yet.
      try { wanted = await pub.estimateGas({ account: wallet.address, ...tx }); } catch (e) { if (n === 8) throw e; await new Promise((r) => setTimeout(r, rehearse ? 200 : 3000)); }
    }
    if (wanted > TX_GAS_CAP) throw new Error(`${title} needs ${wanted} gas, more than one transaction may use`);
    const gas = wanted * 115n / 100n > TX_GAS_CAP ? TX_GAS_CAP : wanted * 115n / 100n;
    const gasPrice = await price();
    // A signed transaction that cannot be paid for would block every restart.
    if (await pub.getBalance({ address: wallet.address }) < gas * gasPrice) throw new Error(`the wallet needs ${formatEther(gas * gasPrice)} tBNB for "${title}". Add some and start again`);
    // A node that lags behind may count too few, so our own count is used as well.
    const nonce = Math.max(await pub.getTransactionCount({ address: wallet.address, blockTag: "pending" }), ...Object.values(state.txs).map((t) => t.nonce + 1));
    const raw = await wallet.signTransaction({ chainId: 97, type: "legacy", nonce, gas, gasPrice, ...tx });
    sent = state.txs[key] = { hash: keccak256(raw), raw, nonce }; save();
    stopAt(`${key}:signed`);
  }
  let problem = "";
  for (let n = 0; ; n++) {
    // Sending the same signed bytes again is harmless: they are one transaction.
    await pub.sendRawTransaction({ serializedTransaction: sent.raw }).catch((e) => { problem = String(e.details ?? e.shortMessage ?? e.message).slice(0, 120); });
    stopAt(`${key}:sent`);
    const receipt = await pub.waitForTransactionReceipt({ hash: sent.hash, timeout: 45_000, pollingInterval: rehearse ? 200 : 1500, confirmations: rehearse ? 1 : 4 }).catch(() => null);
    if (receipt) {
      if (receipt.status !== "success") { delete state.txs[key]; save(); throw new Error(`${title} was refused by the contract: ${sent.hash}. Start again to sign it anew`); }
      Object.assign(sent, { done: true, gas: Number(receipt.gasUsed), created: receipt.contractAddress }); save();
      say(`${title}: ${sent.gas!.toLocaleString("en")} gas${rehearse ? "" : `  https://testnet.bscscan.com/tx/${sent.hash}`}`);
      return sent;
    }
    // Another transaction of this wallet took the number long ago, so this one can never arrive. Sign a new one.
    if (await pub.getTransactionCount({ address: wallet.address, blockNumber: await pub.getBlockNumber() - 20n }).catch(() => 0) > sent.nonce
      && await pub.getTransactionReceipt({ hash: sent.hash }).then(() => false, (e) => e.name === "TransactionReceiptNotFoundError")) {
      delete state.txs[key]; save();
      return step(key, title, make);
    }
    if (n === 6) throw new Error(`${title}: no receipt for ${sent.hash} yet (${problem}). Start again later; it will not be sent twice`);
  }
}
const call = (to: Address, abi: any, functionName: string, args: any[] = []) => ({ to, data: encodeFunctionData({ abi, functionName, args }) });

const vault = (await step("vault", "Deploy vault", () => ({ data: encodeDeployData({ ...Vault, args: [CUSDC, operator, wallet.address, WITHDRAWAL, ROUNDS] }) }))).created!;
const seats: Address[] = [];
for (const [i, name] of names.entries()) seats.push((await step(`seat-${i}`, `Deploy the seat of the ${name}`, () => ({ data: encodeDeployData({ ...Seat, args: [wallet.address] }) }))).created!);
const cup = (await step("cup", "Deploy season", async () => ({ data: encodeDeployData({ ...Cup, args: [{
  token: CUSDC, vault, charities: seats, limits: range(0, 64).map(limitOf), unit: UNIT, seats: 32, rounds: ROUNDS,
  roundLength: MONTH, joinDeadline: (await pub.getBlock()).timestamp + 30n * 86_400n,
}] }) }))).created!;
await step("season", "Tie vault to season", () => call(vault, Vault.abi, "setSeason", [cup]));
await step("mint-float", "Mint test dollars for the float", () => call(USDC, erc20, "mint", [wallet.address, FLOAT]));
await step("approve-float", "Approve float", () => call(USDC, erc20, "approve", [vault, FLOAT]));
await step("float", "Pay float", () => call(vault, Vault.abi, "payFloat"));
for (const [i, name] of names.entries()) {
  await step(`mint-${i}`, `Mint test dollars for the ${name}`, () => call(USDC, erc20, "mint", [seats[i], CONTRIBUTION]));
  await step(`sit-${i}`, `The ${name} takes its seat`, () => call(seats[i], Seat.abi, "sit", [cup]));
}
let sdk: ReturnType<typeof sdkFor> | undefined;
const seal = async (i: number) => encryptList(await (sdk ??= sdkFor(seats[0], 3)), cup, seats[i], mask(state.lists[i]));
const missing = range(0, 3).filter((i) => !state.txs[`list-${i}`]);
if (missing.length) say(`encrypting ${missing.length} lists`);
const ready = Object.fromEntries(missing.map((i) => [i, seal(i)]));
await Promise.all(Object.values(ready));
for (const i of range(0, 3)) await step(`list-${i}`, `The ${names[i]} sends its first list`, async () => {
  const list = await (ready[i] ?? seal(i));
  delete ready[i]; // the season refuses the same sealed list twice
  return call(seats[i], Seat.abi, "send", [list.ticks, list.proof]);
});
await step("open", "Open season", () => call(cup, Cup.abi, "open"));

const total = Object.values(state.txs).reduce((n, t) => n + t.gas!, 0);
const practice = { season: cup, vault, seat: seats[0], seats: 32, cards: 64 };
say(`${Object.keys(state.txs).length} transactions, ${total.toLocaleString("en")} gas`);
if (rehearse) {
  // The site reads these names when it runs against the fork: npm run dev -- --mode rehearsal
  writeFileSync(new URL("../web/.env.rehearsal", import.meta.url), `VITE_RPC=${FORK}\nVITE_SEASON=${cup}\nVITE_SEAT=${seats[0]}\n`);
} else writeFileSync(new URL("../web/src/data/practice.json", import.meta.url), `${JSON.stringify(practice, null, 1)}\n`);
console.log(practice);
process.exit(0);
