// Compares live-season.json, or another record given as an argument, with the public chain: npm run check
// It only reads and needs no key. Build the contracts first (forge build in ../contracts).
//
// Only their owners can open the private values, so what they saw when they opened them stays our statement.
// The checks show that the amounts follow from the published lists, and who has the right to open them.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, parseEventLogs, type Address, type Hex, type TransactionReceipt } from "viem";
import { chain, CUSDC, Cup, HISTORY, UNIT, USDC, Vault, zama } from "./common.ts";
import { limitOf, range, unitsFor } from "./draw.ts";

const season = JSON.parse(readFileSync(process.argv[2] ?? new URL("./live-season.json", import.meta.url), "utf8"));
const pub = createPublicClient({ chain, transport: http(HISTORY, { timeout: 60_000, retryCount: 5 }) });
let done = 0, wrong = 0;
const check = (what: string, ok: boolean) => { done++; if (!ok) wrong++; console.log(`${ok ? "ok   " : "WRONG"} ${what}`); };
const inTurn = async <T, R>(all: T[], f: (x: T) => Promise<R>) => {
  const out: R[] = [];
  for (let i = 0; i < all.length; i += 6) out.push(...await Promise.all(all.slice(i, i + 6).map(f)));
  return out;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a, (_, v) => (typeof v === "bigint" ? String(v) : v)).toLowerCase() === JSON.stringify(b, (_, v) => (typeof v === "bigint" ? String(v) : v)).toLowerCase();

const ROUNDS = 3, SEATS = 32, FLOAT = 288n * UNIT, CONTRIBUTION = 96n * UNIT;
const at = season.addresses, charities: Address[] = at.charities;
const roles: Record<string, Address> = { Sponsor: at.sponsor, Operator: at.operator, Clinic: charities[0], "Food bank": charities[1], "Refugee project": charities[2] };
const wallets = Object.values(roles).map((a) => a.toLowerCase());

// ---------------------------------------------------------------------- the record is complete

const steps = [
  ...range(0, 3).map((i) => `gas-${i}`), "vault", "cup", "season", "mint-float", "approve-float", "float",
  ...range(0, 3).flatMap((i) => [`mint-${i}`, `approve-${i}`, `join-${i}`]), "open", "settle",
  ...range(1, ROUNDS + 1).flatMap((r) => [...range(0, 3).map((i) => `list-${r}-${i}`), `close-${r}`, `withdraw-${r}`]),
];
const payments = [...range(1, ROUNDS + 1).map((r) => `paid-${r}`), "refund-0"];
const sent = season.transactions.filter((t: any) => !t.failed), keys = sent.map((t: any) => t.key);
check("the record has every step of the season once", new Set(keys).size === keys.length && steps.every((s) => keys.includes(s))
  && keys.every((k: string) => steps.includes(k) || payments.includes(k)) && same(season.rounds.map((r: any) => r.month), range(1, ROUNDS + 1)) && same(Object.keys(season.payouts).sort(), [...payments].sort()));

// ---------------------------------------------------------------------------- the transactions

check("the chain is BNB Smart Chain testnet", await pub.getChainId() === season.chainId && season.chainId === 97);
const receipts: TransactionReceipt[] = await inTurn(season.transactions, (t: any) => pub.getTransactionReceipt({ hash: t.hash }));
check(`${receipts.length} transactions are on the chain, each listed once, with the published sender, result, gas, fee and block`,
  new Set(season.transactions.map((t: any) => t.hash)).size === receipts.length && season.transactions.every((t: any, i: number) => {
    const r = receipts[i];
    return same(r.from, roles[t.from]) && r.status === (t.failed ? "reverted" : "success") && Number(r.gasUsed) === t.gas && String(r.gasUsed * r.effectiveGasPrice) === t.feeWei && Number(r.blockNumber) === t.block;
  }));
const fees = receipts.reduce((s, r) => s + r.gasUsed * r.effectiveGasPrice, 0n);
check(`the fees add up to ${season.totalFee} tBNB`, fees === BigInt(Math.round(Number(season.totalFee) * 1e10)) * 10n ** 8n);
const receiptOf = (key: string) => receipts[season.transactions.findIndex((t: any) => t.key === key && !t.failed)];

// ------------------------------------------------------------------------------- the contracts

for (const [key, name, address, artifact] of [["vault", "PayoutVault", at.vault, Vault], ["cup", "Evencup", at.season, Cup]] as const) {
  const receipt = receiptOf(key), tx = await pub.getTransaction({ hash: receipt.transactionHash });
  check(`${name} at ${receipt.contractAddress} was deployed from the code in this repository`, same(receipt.contractAddress, address) && tx.input.startsWith(artifact.bytecode));
}
const ask = (address: Address, abi: any, names: string[]) => pub.multicall({ allowFailure: false, contracts: names.map((functionName) => ({ address, abi, functionName })) as any }) as Promise<any[]>;
check("the season has the published charities, operator, vault, limits, seats, rounds and token",
  same(await ask(at.season, Cup.abi, ["charities", "operator", "vault", "token", "underlying", "limits", "seats", "unit", "rounds", "roundLength"]),
    [charities, at.operator, at.vault, CUSDC, USDC, range(0, 64).map(limitOf), SEATS, String(UNIT), ROUNDS, season.roundSeconds]) && same(at.token, CUSDC));
check("the vault has the published sponsor, operator, season and token",
  same(await ask(at.vault, Vault.abi, ["sponsor", "operator", "season", "token", "rounds", "withdrawal"]), [at.sponsor, at.operator, at.season, CUSDC, ROUNDS, String(96n * UNIT)]));
check("the contracts say that the season is settled, all rounds are withdrawn and the refund is made",
  same(await ask(at.season, Cup.abi, ["settled", "closedRounds"]), [true, ROUNDS]) && same(await ask(at.vault, Vault.abi, ["refunded", "withdrawals"]), [true, ROUNDS]));

// ----------------------------------------------------------------------------------- the money

const erc20 = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
const wrapper = parseAbi(["event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 encryptedAmount, uint64 cleartextAmount)"]);
const moved = (r: TransactionReceipt, to: Address) => parseEventLogs({ abi: erc20, logs: r.logs.filter((l) => same(l.address, USDC)) }).filter((e) => same(e.args.to, to)).reduce((s, e) => s + e.args.value, 0n);
const paidIn = moved(receiptOf("float"), at.vault) + range(0, 3).reduce((s, i) => s + moved(receiptOf(`join-${i}`), at.season), 0n);
let paidOut = 0n;
for (const key of payments) {
  const p = season.payouts[key], refund = key === "refund-0", to = refund ? at.sponsor : at.operator, amount = refund ? FLOAT : 96n * UNIT;
  const hash: Hex = p.hash ?? receiptOf(key).transactionHash, r = await pub.getTransactionReceipt({ hash });
  // The request that our contract made is the one that this transaction paid.
  const [asked]: any[] = parseEventLogs({ abi: Vault.abi, eventName: refund ? "Refunded" : "Withdrawn", logs: receiptOf(refund ? "settle" : key.replace("paid", "withdraw")).logs.filter((l) => same(l.address, at.vault)) } as any);
  const answered = parseEventLogs({ abi: wrapper, logs: r.logs.filter((l) => same(l.address, CUSDC)) }).filter((e) => e.args.unwrapRequestId === asked.args.requestId);
  const stranger = !wallets.includes(r.from.toLowerCase()), arrived = moved(r, to);
  check(`${key}: ${Number(amount) / 1e6} test dollars arrived for this request${stranger ? `, sent by ${r.from}, which is none of our wallets` : ""}`,
    r.status === "success" && stranger === !!p.finalizedBySomebodyElse && String(amount) === p.amount && arrived === amount && answered.length === 1 && same(answered[0].args.receiver, to) && answered[0].args.cleartextAmount === amount);
  paidOut += arrived;
}
check(`${Number(paidIn) / 1e6} test dollars went in and the same amount came out`, paidIn === FLOAT + 3n * CONTRIBUTION && paidOut === paidIn);

// -------------------------------------------------------------------------- the private values

const acl = parseAbi(["function persistAllowed(bytes32 handle, address account) view returns (bool)"]);
const mayOpen = (who: Address[], handles: Hex[]) => pub.multicall({ allowFailure: false, contracts: who.flatMap((a) =>
  handles.map((h) => ({ address: zama.aclContractAddress as Address, abi: acl, functionName: "persistAllowed", args: [h, a] }) as const)) });
for (const round of season.rounds) {
  const { month, asked, lists, answers, salt } = round;
  const sealed = await pub.readContract({ address: at.season, abi: Cup.abi, functionName: "unitsOf", args: [month] }) as Hex[];
  check(`round ${month}: the sealed amounts are the published ones`, sealed.length === 64 && new Set(sealed).size === 64 && same(sealed, round.sealedAmounts));
  const may = await mayOpen([at.operator, ...charities, at.sponsor], sealed);
  check(`round ${month}: the operator may open all 64 amounts, the charities and the sponsor none`, may.length === 320 && may.slice(0, 64).every(Boolean) && !may.slice(64).some(Boolean));
  check(`round ${month}: the opened amounts and the hash follow from the published lists`, same(round.opened.units, unitsFor(lists)) && lists.every((l: number[]) => l.length <= SEATS)
    && createHash("sha256").update(`evencup:${month}:${asked.join(",")}:${answers}:${salt}`).digest("hex") === round.commitment);
}
const bits = await Promise.all(charities.map((c) => pub.readContract({ address: at.season, abi: Cup.abi, functionName: "acceptedOf", args: [c] }) as Promise<Hex>));
const mayRead = await mayOpen(charities, bits);
check("each charity may open the answer to its own last list, and no other charity's", mayRead.length === 9 && mayRead.every((ok, i) => ok === (i % 4 === 0)));

console.log(wrong ? `${wrong} of ${done} checks failed` : `all ${done} checks passed. Not checked, because only the owners can: what they saw when they opened their values.`);
process.exit(wrong ? 1 : 0);
