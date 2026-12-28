// Asks public nodes of BNB Smart Chain testnet. It only reads. Loaded when it is needed, not with the page.
import { createPublicClient, http, parseAbi, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { ACCESS_LIST, practice, PUBLIC_RPC } from "../send/config.ts";
import { MONTHS, readers, rows, season, type Practice, type Reading, type Receipt } from "./facts.ts";

/** BNB Chain's own nodes keep every transaction. The other one is quicker and forgets them after about an hour. */
const HISTORY = ["https://data-seed-prebsc-1-s1.bnbchain.org:8545", "https://data-seed-prebsc-2-s1.bnbchain.org:8545"];
const NODES = [PUBLIC_RPC, ...HISTORY];
/** A small question shows quickly whether a node is there. The 1,152 questions are half a megabyte, and a slow line needs time to send them. */
const WAIT = 6_000, LONG = 45_000;

const abi = parseAbi([
  "function unitsOf(uint8 round) view returns (bytes32[])", "function closedRounds() view returns (uint8)", "function rounds() view returns (uint8)", "function nextCloseAt() view returns (uint64)",
  "function withdrawals() view returns (uint8)", "function withdrawal() view returns (uint64)",
  "function persistAllowed(bytes32 handle, address account) view returns (bool)", "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  "function getBlockNumber() view returns (uint256)",
]);

/** Goes through the nodes until one answers. */
async function anyOf<T>(nodes: string[], ask: (node: string) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const node of nodes) try { return await ask(node); } catch (e) { last = e; }
  throw last;
}
const at = (address: string, functionName: string, args: unknown[] = []) => ({ address: address as Address, abi, functionName, args });
/** Several questions in one call, so that all answers come from one block. */
const ask = (node: string, contracts: unknown[], timeout = WAIT) => createPublicClient({ chain: bscTestnet, transport: http(node, { timeout, retryCount: 0 }) })
  .multicall({ contracts: contracts as any, allowFailure: false, batchSize: 0 }) as Promise<any[]>;

/** Two requests: the sealed values, then who may open each. The second one also says in which block it was answered. */
export const readRights = () => anyOf(NODES, async (node): Promise<Reading> => {
  const [withdrawals, rounds, withdrawal, ...months] = await ask(node, [
    at(season.vault, "withdrawals"), at(season.vault, "rounds"), at(season.vault, "withdrawal"),
    ...Array.from({ length: MONTHS }, (_, m) => at(season.season, "unitsOf", [m + 1])),
  ]);
  const sealed: Hex[] = months.flat();
  const [block, ...answers] = await ask(node, [
    at(bscTestnet.contracts.multicall3.address, "getBlockNumber"),
    ...readers.flatMap((r) => sealed.map((h) => (r.address ? at(ACCESS_LIST, "persistAllowed", [h, r.address]) : at(ACCESS_LIST, "isAllowedForDecryption", [h])))),
  ], LONG);
  return {
    node: new URL(node).hostname, block: Number(block), at: Date.now(), sealed,
    may: readers.map((_, i) => answers.slice(i * sealed.length, (i + 1) * sealed.length)),
    withdrawals, rounds, withdrawal: Number(withdrawal) / 1e6,
  };
});

/** Where the practice season stands. It changes while the page is open, so it is asked on its own. */
export const readPractice = () => anyOf(NODES, async (node): Promise<Practice> => {
  const [closed, rounds, closesAt] = await ask(node, ["closedRounds", "rounds", "nextCloseAt"].map((name) => at(practice!.season, name)));
  return { closed, rounds, closesAt: Number(closesAt) };
});

const post = async (node: string, body: unknown, timeout = WAIT) => {
  const r = await fetch(node, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`${node} answered ${r.status}`);
  return r.json();
};

/** The number of the newest block. */
export const head = () => anyOf(NODES, async (node) => {
  const block = Number((await post(node, { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] })).result);
  if (!block) throw new Error(`${node} did not say its block`);
  return block;
});

/** The receipts of all recorded transactions, in one request. */
export const receipts = () => anyOf(HISTORY, async (node): Promise<Map<string, Receipt>> => {
  const all = await post(node, rows.map((r, id) => ({ jsonrpc: "2.0", id, method: "eth_getTransactionReceipt", params: [r.hash] })), LONG);
  // A node that has lost a receipt says nothing about it, so the next node is asked.
  if (!Array.isArray(all) || all.length !== rows.length || all.some((a) => !a.result)) throw new Error(`${node} did not answer every question`);
  return new Map(all.map((a) => [a.result.transactionHash, a.result]));
});
