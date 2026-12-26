// Plays one season of three rounds on the public BSC testnet, with real decryption. The families are invented.
//
//   npm run rehearse                     the same steps on a local fork, with Anvil's public test accounts
//   npm run live -- --wallet 0x...       the real thing; asks for the password of the key file and for a yes
//
// It can be stopped at any moment and started again: every transaction is written down before it is sent, so nothing
// is ever paid twice. The wallet deploys, pays the float and pays all gas. The operator and the three charities are
// helper accounts derived from the wallet, so there is no second secret to keep.
//
// A fork cannot open private values, because Zama's key holders do not see it. The rehearsal checks who may open what
// in the chain's access list and uses the known answers. Live, every value is opened by its owner through Zama.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";
import { NotEntitledError } from "@zama-fhe/sdk";
import { openAll } from "./opening.ts";
import {
  concat, createPublicClient, createTestClient, encodeDeployData, encodeFunctionData, formatEther, getAddress, http, keccak256, parseAbi, toHex,
  type Address, type Hex, type LocalAccount,
} from "viem";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { CUSDC, Cup, FORK, LIVE, TX_GAS_CAP, UNIT, USDC, Vault, WITHDRAWAL, chain, encryptList, erc20, sdkFor, zama } from "./common.ts";
import { limitOf, mask, plan, range, readEvents, unitsFor, type Log, type Plan } from "./draw.ts";
import { askHidden, openKeystore } from "./keystore.ts";

const ROUNDS = 3, ROUND_SECONDS = 300, CONTRIBUTION = 32n * UNIT * BigInt(ROUNDS), FLOAT = WITHDRAWAL * BigInt(ROUNDS);
const CHARITY_GAS = 100_000_000n, WALLET_GAS = 60_000_000n; // about three times what a rehearsal uses, in case gas gets dearer
const MAX_GAS_PRICE = 1_000_000_000n; // ten times the usual testnet price; above it something is wrong
const KEY_FILE = "evencup-testnet";
const names = ["Clinic", "Food bank", "Refugee project"];

const flags = process.argv.slice(2);
const rehearse = flags.includes("--rehearse");
const walletFlag = flags[flags.indexOf("--wallet") + 1];
if (!rehearse && !flags.includes("--wallet")) throw new Error("say which wallet pays: npm run live -- --wallet 0x...   (or: npm run rehearse)");
const url = rehearse ? FORK : LIVE;
const file = (kind: string) => new URL(`./${rehearse ? "rehearsal" : "live"}-${kind}.json`, import.meta.url);

const pub = createPublicClient({ chain, transport: http(url, { timeout: 120_000, retryCount: 5 }) });
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const say = (text: string) => console.log(`${new Date().toISOString().slice(11, 19)}  ${text}`);
/** Public nodes lag behind each other, and Zama needs a moment to see a new value. */
async function retry<T>(what: string, times: number, wait: number, f: () => Promise<T>, final: (e: any) => boolean = () => false): Promise<T> {
  for (let n = 1; ; n++) {
    try { return await f(); } catch (e: any) {
      if (n >= times || final(e)) throw e;
      say(`${what}: ${String(e.shortMessage ?? e.message).split("\n")[0].slice(0, 140)}; trying again (${n}/${times})`);
      await sleep(wait);
    }
  }
}

// ------------------------------------------------------------------ accounts

const node: any = await pub.request({ method: "anvil_nodeInfo" as any }).catch(() => null);
if (rehearse && !node?.forkConfig?.forkUrl) throw new Error("start the local fork first: npm run fork");
if (!rehearse && node) throw new Error("this is not the public chain");
if (await pub.getChainId() !== 97) throw new Error("this is not BSC testnet");

interface Roles { wallet: LocalAccount; operator: LocalAccount; charities: LocalAccount[] }
async function openRoles(): Promise<Roles> {
  if (rehearse) {
    const known = range(0, 5).map((addressIndex) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex }));
    return { wallet: known[0], operator: known[1], charities: known.slice(2) };
  }
  const json = readFileSync(`${homedir()}/.foundry/keystores/${KEY_FILE}`, "utf8");
  const wallet = privateKeyToAccount(openKeystore(json, await askHidden(`Password of the key file "${KEY_FILE}": `)));
  if (wallet.address !== getAddress(walletFlag)) throw new Error(`the key file belongs to ${wallet.address}, not to ${walletFlag}`);
  // Signatures are deterministic, so the same wallet always gets the same helpers. Checked, because money goes there.
  const secret = async () => wallet.signMessage({ message: "Evencup test season: helper accounts. Never sign this for anybody else." });
  const [a, b] = [await secret(), await secret()];
  if (a !== b) throw new Error("this wallet does not sign the same way twice");
  const helper = (role: string) => privateKeyToAccount(keccak256(concat([a, toHex(role)])));
  return { wallet, operator: helper("operator"), charities: names.map(helper) };
}
const { wallet, operator, charities } = await openRoles();

// ----------------------------------------------------------- what has been done

interface Sent { title: string; from: Address; nonce: number; hash: Hex; raw?: Hex; calldataBytes: number; block?: number; gas?: number; feeWei?: string; failed?: boolean; created?: Address | null; logs?: Log[] }
interface Opened { units: number[]; accepted: boolean[]; deniedByAccessList: number }
interface Paid { amount: string; finalizedBySomebodyElse?: boolean; hash?: Hex }
interface State { wallet: Address; plans: Plan[]; startUsdc: Record<Address, string>; txs: Record<string, Sent>; opened: Record<number, Opened>; paidOut: Record<string, Paid> }
const save = () => { const to = file("state"), tmp = new URL(`${to.href}.tmp`); writeFileSync(tmp, JSON.stringify(state, null, 1), { flush: true }); renameSync(tmp, to); };
const usdcOf = (a: Address) => pub.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [a] }) as Promise<bigint>;

let state: State;
if (existsSync(file("state"))) {
  state = JSON.parse(readFileSync(file("state"), "utf8"));
  if (state.wallet !== wallet.address) throw new Error("the saved season belongs to another wallet");
  say(`going on with the saved season: ${Object.values(state.txs).filter((t) => t.block).length} transactions done`);
} else {
  // All three rounds are drawn and hashed here, before the first list is encrypted.
  const startUsdc = Object.fromEntries(await Promise.all([wallet, operator, ...charities].map(async (a) => [a.address, String(await usdcOf(a.address))])));
  state = { wallet: wallet.address, plans: range(1, ROUNDS + 1).map(plan), startUsdc, txs: {}, opened: {}, paidOut: {} };
  if (rehearse) await prepareFork();
}

/** Anvil's accounts are public, so other people have used them on the real testnet. Start them clean. */
async function prepareFork() {
  const test = createTestClient({ chain, mode: "anvil", transport: http(FORK) });
  await test.setBlockGasLimit({ gasLimit: 100_000_000n });
  for (const a of [wallet, operator, ...charities]) { await test.setCode({ address: a.address, bytecode: "0x" }); await test.setBalance({ address: a.address, value: 0n }); }
  await test.setBalance({ address: wallet.address, value: 10n ** 17n }); // 0.1, what the real wallet is asked to hold
}

// ---------------------------------------------------------------- transactions

/** Rehearsal only: stop dead at a named point, to prove that a restart goes on without paying twice. */
const stopAt = (point: string) => { if (rehearse && process.env.EVENCUP_STOP === point) { say(`stopped on purpose at ${point}`); process.exit(9); } };
const receiptOf = (hash: Hex) => pub.getTransactionReceipt({ hash }).catch(() => null);

async function price() {
  if (rehearse) return 100_000_000n; // the usual testnet price; a fork suggests ten times more
  const p = await pub.getGasPrice();
  if (p > MAX_GAS_PRICE) throw new Error(`gas costs ${p} wei, far more than usual. Nothing was sent; try later`);
  return p > 100_000_000n ? p : 100_000_000n;
}

async function sign(key: string, title: string, from: LocalAccount, tx: { to?: Address; data?: Hex; value?: bigint }): Promise<Sent> {
  const wanted: bigint = await retry(title, 6, 4, () => pub.estimateGas({ account: from.address, ...tx } as any));
  if (wanted > TX_GAS_CAP) throw new Error(`${title} needs ${wanted} gas, more than one transaction may use`);
  const gas = wanted * 115n / 100n > TX_GAS_CAP ? TX_GAS_CAP : wanted * 115n / 100n;
  const known = Object.values(state.txs).filter((t) => t.from === from.address).map((t) => t.nonce + 1);
  const nonce = Math.max(await pub.getTransactionCount({ address: from.address }), ...known);
  const gasPrice = await price();
  // Checked before anything is written down: a signed transaction that cannot be paid for would block every restart.
  const cost = gas * gasPrice + (tx.value ?? 0n);
  await retry(title, 4, 4, async () => {
    const has = await pub.getBalance({ address: from.address });
    if (has < cost) throw new Error(`${from.address} holds ${formatEther(has)} tBNB and this needs ${formatEther(cost)}. Nothing was signed; start again when gas is cheaper`);
  });
  const raw = await from.signTransaction({ chainId: 97, type: "legacy", nonce, gas, gasPrice, ...tx } as any);
  const sent: Sent = { title, from: from.address, nonce, hash: keccak256(raw), raw, calldataBytes: tx.data ? (tx.data.length - 2) / 2 : 0 };
  state.txs[key] = sent; save();
  stopAt(`${key}:signed`);
  return sent;
}

/** True once its number was used by another transaction that is many blocks deep, so this one can never be mined. */
async function isReplaced(sent: Sent) {
  const head = await pub.getBlockNumber();
  const used = await pub.getTransactionCount({ address: sent.from, blockNumber: rehearse ? head : head - 20n }).catch(() => 0);
  return used > sent.nonce && !(await receiptOf(sent.hash));
}

/** Sends a transaction once, whatever happens in between, and returns it when it is final. */
async function step(key: string, title: string, from: LocalAccount, make: () => Promise<{ to?: Address; data?: Hex; value?: bigint }> | { to?: Address; data?: Hex; value?: bigint }): Promise<Sent> {
  let sent = state.txs[key];
  if (sent?.block) return sent;
  sent ??= await sign(key, title, from, await make());
  let receipt = await receiptOf(sent.hash), problem = "";
  for (let n = 0; !receipt; n++) {
    if (n > 0 && await isReplaced(sent)) {
      say(`${title}: another transaction of this wallet took its place, signing it again`);
      delete state.txs[key]; save();
      return step(key, title, from, make);
    }
    if (n === 8) throw new Error(`${title}: no receipt for ${sent.hash} yet (${problem}). Start again later; it will not be sent twice`);
    // Sending the same signed bytes again is harmless: they are one transaction.
    await pub.sendRawTransaction({ serializedTransaction: sent.raw! }).catch((e) => { problem = String(e.details ?? e.shortMessage ?? e.message).slice(0, 120); });
    stopAt(`${key}:sent`);
    receipt = await pub.waitForTransactionReceipt({ hash: sent.hash, timeout: rehearse ? 60_000 : 45_000, pollingInterval: rehearse ? 200 : 1500 }).catch(() => null);
  }
  if (!rehearse) {
    await retry(`${title}: waiting for more blocks`, 40, 2, async () => { if (await pub.getBlockNumber() < receipt!.blockNumber + 5n) throw new Error("not final yet"); });
    receipt = await retry(title, 5, 3, () => pub.getTransactionReceipt({ hash: sent.hash }));
  }
  if (receipt.status !== "success") {
    delete state.txs[key];
    state.txs[`${key} (failed ${sent.nonce})`] = { ...sent, block: Number(receipt.blockNumber), gas: Number(receipt.gasUsed), feeWei: String(receipt.gasUsed * receipt.effectiveGasPrice), failed: true, raw: undefined };
    save();
    throw new Error(`${title} was refused by the contract: ${sent.hash}`);
  }
  Object.assign(sent, {
    block: Number(receipt.blockNumber), gas: Number(receipt.gasUsed), feeWei: String(receipt.gasUsed * receipt.effectiveGasPrice), created: receipt.contractAddress,
    logs: receipt.logs.map((l) => ({ address: l.address, topics: l.topics, data: l.data })), raw: undefined,
  });
  save();
  say(`${title}: ${sent.gas!.toLocaleString("en")} gas${rehearse ? "" : `  https://testnet.bscscan.com/tx/${sent.hash}`}`);
  stopAt(key);
  return sent;
}
const call = (to: Address, abi: any, functionName: string, args: any[] = []) => ({ to, data: encodeFunctionData({ abi, functionName, args }) });
const read = (address: Address, abi: any, functionName: string, args: any[] = []) => retry(functionName, 5, 3, () => pub.readContract({ address, abi, functionName, args })) as Promise<any>;

// ----------------------------------------------------------------- opening values

const acl = parseAbi(["function persistAllowed(bytes32 handle, address account) view returns (bool)"]);
const mayOpen = (handle: Hex, who: Address) => read(zama.aclContractAddress as Address, acl, "persistAllowed", [handle, who]) as Promise<boolean>;
const sdks = new Map<Address, ReturnType<typeof sdkFor>>();
const sdkOf = (a: LocalAccount) => { if (!sdks.has(a.address)) sdks.set(a.address, sdkFor(a)); return sdks.get(a.address)!; };
const never = (e: any) => e instanceof NotEntitledError;

/** Opens values as `who`. In a rehearsal `known` stands in for Zama's answer. */
async function open(what: string, who: LocalAccount, cup: Address, handles: Hex[], known: (number | boolean)[]) {
  if (!(await Promise.all(handles.map((h) => mayOpen(h, who.address)))).every(Boolean)) throw new Error(`${what}: the access list does not allow it`);
  if (rehearse) return known;
  const sdk = await sdkOf(who);
  const values = await openAll((asked) => retry(what, 30, 10, () => sdk.decryption.decryptValues(asked as any), never) as any, handles, cup);
  return values.map((v) => (typeof v === "boolean" ? v : Number(v)));
}

/** Tries to open a value as somebody who may not. The access list on the chain says no, and Zama's SDK reads it and
 *  stops there, so the key holders are never asked. Anything but this answer stops the season. */
async function mustBeDenied(what: string, who: LocalAccount, cup: Address, handle: Hex) {
  if (await mayOpen(handle, who.address)) throw new Error(`${what}: the access list allows it`);
  const sdk = await sdkOf(who);
  try { await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: cup }] as any); } catch (e) { if (never(e)) return; throw e; }
  throw new Error(`${what}: the value was opened`);
}

const token = parseAbi([
  "function finalizeUnwrap(bytes32,uint64,bytes)", "function unwrapRequester(bytes32) view returns (address)",
  "event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 encryptedAmount, uint64 cleartextAmount)",
]);
/** The token pays out once the public amount is opened and signed by Zama's key holders. Anyone may hand that in, and on
 *  the testnet a stranger's bot often does so within 15 seconds. The money still goes to the right place. */
async function cashOut(key: string, title: string, request: Hex, amount: bigint, since: number) {
  if (state.paidOut[key]) return;
  // Reads at a block that has the request, because a node that lags behind would also answer "no request".
  const isDone = () => retry(title, 6, 3, async () => {
    const head = await pub.getBlockNumber();
    if (head < BigInt(since)) throw new Error("the node is behind");
    return BigInt(await pub.readContract({ address: CUSDC, abi: token, functionName: "unwrapRequester", args: [request], blockNumber: head })) === 0n;
  });
  let paid: Paid = { amount: String(amount) };
  try {
    if (rehearse) await finalizeOnFork(key, title, request, amount);
    else if (!state.txs[key] && await isDone()) throw new Error("already paid");
    else await step(key, title, wallet, async () => {
      const sdk = await sdkOf(wallet);
      const open: any = await retry(title, 30, 3, () => sdk.decryption.decryptPublicValues([request]));
      if (BigInt(open.clearValues[request]) !== amount) throw new Error(`${title}: opened ${open.clearValues[request]}, expected ${amount}`);
      return call(CUSDC, token, "finalizeUnwrap", [request, amount, open.decryptionProof]);
    });
  } catch (e) {
    if (state.txs[key] || !(await isDone())) throw e;
    // Old logs are not kept for long by public nodes, so the link to the stranger's transaction may be missing.
    // A range that ends after the newest block is refused.
    const head = await pub.getBlockNumber(), last = BigInt(since) + 5000n;
    const [log] = await pub.getLogs({ address: CUSDC, event: token[2], args: { unwrapRequestId: request }, fromBlock: BigInt(since), toBlock: head < last ? head : last }).catch(() => []);
    if (log && log.args.cleartextAmount !== amount) throw new Error(`${title}: ${log.args.cleartextAmount} was paid, expected ${amount}`);
    paid = { ...paid, finalizedBySomebodyElse: true, hash: log?.transactionHash };
    say(`${title}: somebody else handed in the signatures first, the money was paid${log ? ` (${log.transactionHash})` : ""}`);
  }
  state.paidOut[key] = paid; save();
}

/** The key holders cannot sign for a fork, so their signature check is switched off for this one transaction. */
async function finalizeOnFork(key: string, title: string, request: Hex, amount: bigint) {
  const test = createTestClient({ chain, mode: "anvil", transport: http(FORK) }), kms = zama.kmsContractAddress as Address, yes: Hex = "0x600160005260206000f3";
  const real = await pub.getCode({ address: kms });
  await test.setCode({ address: kms, bytecode: yes });
  const tx = call(CUSDC, token, "finalizeUnwrap", [request, amount, "0x"]);
  try {
    if (process.env.EVENCUP_BOT === key) { // play the stranger's bot
      const bot: Address = "0x00000000000000000000000000000000E7e2C0b0";
      await test.setBalance({ address: bot, value: 10n ** 18n }); await test.impersonateAccount({ address: bot });
      await pub.waitForTransactionReceipt({ hash: await pub.request({ method: "eth_sendTransaction" as any, params: [{ from: bot, ...tx }] as any }) });
    }
    await step(key, title, wallet, () => tx);
  } finally { if (real !== yes) await test.setCode({ address: kms, bytecode: real! }); }
}

// ------------------------------------------------------------------- the season

const gasPrice = await price();
const perCharity = CHARITY_GAS * gasPrice, budget = perCharity * 3n + WALLET_GAS * gasPrice;
const balance = await pub.getBalance({ address: wallet.address });
say(`wallet ${wallet.address} holds ${formatEther(balance)} tBNB`);
say(`operator ${operator.address}`);
charities.forEach((c, i) => say(`${names[i].toLowerCase()} ${c.address}`));
if (!Object.keys(state.txs).length) {
  if (balance < budget) throw new Error(`the season needs up to ${formatEther(budget)} tBNB. Nothing was sent`);
  if (!rehearse) {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question(`\nThis sends about 40 transactions on the public testnet and uses at most ${formatEther(budget)} tBNB.\nIt takes about 45 minutes. Type "yes" to start: `);
    ask.close();
    if (answer.trim() !== "yes") { say("nothing was sent"); process.exit(0); }
  }
}
save();

for (const [i, c] of charities.entries()) await step(`gas-${i}`, `Gas for the ${names[i].toLowerCase()}`, wallet, () => ({ to: c.address, value: perCharity }));
const vault = (await step("vault", "Deploy vault", wallet, () => ({ data: encodeDeployData({ ...Vault, args: [CUSDC, operator.address, wallet.address, WITHDRAWAL, ROUNDS] }) }))).created!;
const cup = (await step("cup", "Deploy season", wallet, async () => ({ data: encodeDeployData({ ...Cup, args: [{
  token: CUSDC, vault, charities: charities.map((c) => c.address), limits: range(0, 64).map(limitOf), unit: UNIT, seats: 32, rounds: ROUNDS,
  roundLength: ROUND_SECONDS, joinDeadline: (await pub.getBlock()).timestamp + 86_400n,
}] }) }))).created!;
await step("season", "Tie vault to season", wallet, () => call(vault, Vault.abi, "setSeason", [cup]));
await step("mint-float", "Mint test dollars for the float", wallet, () => call(USDC, erc20, "mint", [wallet.address, FLOAT]));
await step("approve-float", "Approve float", wallet, () => call(USDC, erc20, "approve", [vault, FLOAT]));
await step("float", "Pay float", wallet, () => call(vault, Vault.abi, "payFloat"));
for (const [i, c] of charities.entries()) {
  await step(`mint-${i}`, `${names[i]}: mint test dollars`, c, () => call(USDC, erc20, "mint", [c.address, CONTRIBUTION]));
  await step(`approve-${i}`, `${names[i]}: approve`, c, () => call(USDC, erc20, "approve", [cup, CONTRIBUTION]));
  await step(`join-${i}`, `${names[i]}: join`, c, () => call(cup, Cup.abi, "join"));
}

/** Reads an event argument that our own contracts wrote. */
const events = (s: Sent) => readEvents(s.logs!, { [cup.toLowerCase()]: "Evencup", [vault.toLowerCase()]: "Vault" }).events;
const encryptor = await sdkFor(charities[0].address, 3);
for (const { month: round, lists } of state.plans) {
  const missing = charities.map((_, i) => i).filter((i) => !state.txs[`list-${round}-${i}`]);
  if (missing.length) say(`round ${round}: encrypting ${missing.length} lists`);
  const sealed = Object.fromEntries(await Promise.all(missing.map(async (i) => [i, await retry("encryption", 5, 10, () => encryptList(encryptor, cup, charities[i].address, mask(lists[i])))])));
  for (const [i, c] of charities.entries()) await step(`list-${round}-${i}`, `Round ${round}: ${names[i].toLowerCase()} sends its list`, c, () => call(cup, Cup.abi, "submit", [sealed[i].ticks, sealed[i].proof]));
  if (round === 1) await step("open", "Open season", wallet, () => call(cup, Cup.abi, "open"));

  if (!state.txs[`close-${round}`]) {
    const due = Number(await read(cup, Cup.abi, "nextCloseAt"));
    if (rehearse) {
      const test = createTestClient({ chain, mode: "anvil", transport: http(FORK) });
      if (Number((await pub.getBlock()).timestamp) < due) { await test.setNextBlockTimestamp({ timestamp: BigInt(due + 1) }); await test.mine({ blocks: 1 }); }
    } else for (let left; (left = due + 3 - Number((await pub.getBlock()).timestamp)) > 0;) { say(`round ${round} can be closed in ${left} s`); await sleep(Math.min(left, 60)); }
  }
  await step(`close-${round}`, `Round ${round}: close`, wallet, () => call(cup, Cup.abi, "closeRound"));
  const out = await step(`withdraw-${round}`, `Round ${round}: withdraw`, wallet, () => call(vault, Vault.abi, "withdraw"));
  await cashOut(`paid-${round}`, `Round ${round}: pay the operator`, events(out).find((e) => e.name === "Withdrawn")!.args.requestId as Hex, WITHDRAWAL, out.block!);

  if (!state.opened[round]) {
    const handles: Hex[] = await read(cup, Cup.abi, "unitsOf", [round]);
    const should = unitsFor(lists);
    const units = await open(`Round ${round}: operator opens the amounts`, operator, cup, handles, should) as number[];
    if (units.join() !== should.join()) throw new Error(`round ${round}: the opened amounts are not what the lists add up to`);
    const accepted: boolean[] = [];
    let deniedByAccessList = 0;
    for (const [i, c] of charities.entries()) {
      const bit: Hex = await read(cup, Cup.abi, "acceptedOf", [c.address]);
      accepted.push((await open(`Round ${round}: ${names[i].toLowerCase()} opens its own answer`, c, cup, [bit], [true]))[0] as boolean);
      for (const h of handles) if (await mayOpen(h, c.address)) throw new Error(`the ${names[i].toLowerCase()} may open an amount`);
      await mustBeDenied(`Round ${round}: ${names[i].toLowerCase()} tries to open an amount`, c, cup, handles[lists[i][0]]);
      deniedByAccessList++;
    }
    if (!accepted.every(Boolean)) throw new Error(`round ${round}: a correct list was not accepted`);
    state.opened[round] = { units, accepted, deniedByAccessList }; save();
    say(`round ${round}: ${rehearse ? "access list checked" : "opened"}: ${units.reduce((a, b) => a + b, 0)} units for the operator, 3 lists accepted, 3 charities denied by the access list`);
  }
}
encryptor.terminate?.();

const settled = await step("settle", "Settle", wallet, () => call(cup, Cup.abi, "settle"));
for (const [n, e] of events(settled).filter((e) => e.name === "Refunded").entries()) await cashOut(`refund-${n}`, `Refund ${n + 1}`, e.args.requestId as Hex, BigInt(e.args.amount as number), settled.block!);

// -------------------------------------------------------------- check and write down

const gained = async (a: LocalAccount) => await usdcOf(a.address) - BigInt(state.startUsdc[a.address]);
const money = { operator: await gained(operator), sponsor: await gained(wallet), charities: await Promise.all(charities.map(gained)), season: await usdcOf(cup), vault: await usdcOf(vault) };
const rest = CONTRIBUTION * 3n - FLOAT;
if (money.operator !== FLOAT || money.sponsor !== FLOAT + rest % 3n || money.charities.some((m) => m !== rest / 3n) || money.season || money.vault) throw new Error(`the money does not add up: ${JSON.stringify(money, (_, v) => (typeof v === "bigint" ? String(v) : v))}`);

const known: Record<string, string> = Object.fromEntries([[cup, "Evencup"], [vault, "Vault"], [CUSDC, "Token"], [operator.address, "Operator"], [wallet.address, "Sponsor"], ...charities.map((c, i) => [c.address, names[i]])].map(([a, n]) => [a.toLowerCase(), n]));
const all = Object.entries(state.txs).map(([key, t]) => ({ key, title: t.title, from: known[t.from.toLowerCase()], hash: t.hash, block: t.block, gas: t.gas, feeWei: t.feeWei, failed: t.failed, calldataBytes: t.calldataBytes, ...(t.logs ? readEvents(t.logs, known) : {}) }));
const fee = Object.values(state.txs).reduce((s, t) => s + BigInt(t.feeWei ?? 0), 0n);
writeFileSync(file("season"), JSON.stringify({
  what: rehearse ? "Rehearsal on a local fork. Private values were not opened." : "One season on the public BSC testnet. Amounts and answers were opened by their owners through Zama. The access list denied the charities the amounts; the SDK stops such a request before it is sent. Invented families.",
  date: new Date().toISOString(), chainId: 97, roundSeconds: ROUND_SECONDS, addresses: { season: cup, vault, token: CUSDC, operator: operator.address, sponsor: wallet.address, charities: charities.map((c) => c.address) },
  rounds: await Promise.all(state.plans.map(async (p) => ({ ...p, sealedAmounts: await read(cup, Cup.abi, "unitsOf", [p.month]), opened: rehearse ? null : state.opened[p.month] }))),
  payouts: state.paidOut, totalFee: formatEther(fee), transactions: all,
}, null, 1) + "\n");
say(`done: ${all.length} transactions, ${formatEther(fee)} tBNB in fees, all money accounted for`);
for (const s of sdks.values()) (await s).terminate?.();
process.exit(0);
