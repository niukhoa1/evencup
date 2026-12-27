// Everything that talks to BNB Smart Chain testnet or to a wallet. Loaded when it is needed, not with the page.
import {
  createPublicClient, createWalletClient, custom, formatEther, getAddress, http, parseAbi, parseEventLogs, toHex,
  WaitForTransactionReceiptTimeoutError, type EIP1193Provider,
} from "viem";
import { bscTestnet } from "viem/chains";
import { ACCESS_LIST, EXPLORER, practice, PUBLIC_RPC, type Hex } from "./config.ts";
import { Shown } from "./problem.ts";
import type { Receipt, Sealed } from "./state.ts";

export type Provider = EIP1193Provider;

const abi = parseAbi([
  "function send(bytes32[] ticks, bytes proof)",
  "event Passed(address indexed visitor, uint8 indexed round)",
  "error WrongPhase()", "error SameListAgain()", "error NotPaid()", "error NotCharity()", "error BadList()", "error ProofRequired()", "error OtherOrder()",
  "event Allowed(address indexed caller, address indexed account, bytes32 handle)",
]);
/** The most gas one transaction may use on this chain. */
const GAS_CAP = 16_777_216n;
/** Asks for the check. Any address will do, because nothing is sent or paid. */
const NOBODY = "0x000000000000000000000000000000000000dEaD";

const seat = practice!.seat;
const pub = createPublicClient({ chain: bscTestnet, transport: http(practice!.rpc, { timeout: 60_000, retryCount: 3 }) });
const list = (sealed: Sealed) => ({ address: seat, abi, functionName: "send", args: [sealed.ticks, sealed.proof] }) as const;

/** Runs the transaction on a node without sending it. The contract checks the proof and its own rules. */
export async function check(sealed: Sealed) {
  await pub.simulateContract({ ...list(sealed), account: NOBODY });
}

const walletOf = (provider: Provider, account: Hex) => createWalletClient({ chain: bscTestnet, transport: custom(provider), account });

async function useTestnet(provider: Provider) {
  const chainId = toHex(bscTestnet.id);
  if (Number(await provider.request({ method: "eth_chainId" })) === bscTestnet.id) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902 && (e as { data?: { originalError?: { code?: number } } }).data?.originalError?.code !== 4902) throw e;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId, chainName: "BNB Smart Chain Testnet", nativeCurrency: bscTestnet.nativeCurrency, rpcUrls: [PUBLIC_RPC], blockExplorerUrls: [EXPLORER] }],
    });
  }
  if (Number(await provider.request({ method: "eth_chainId" })) !== bscTestnet.id) throw new Shown("Please switch your wallet to BNB Smart Chain testnet, then try again.");
}

/** Sends the list. Returns once the wallet has given a transaction hash. */
export async function send(provider: Provider, sealed: Sealed): Promise<{ hash: Hex; from: Hex }> {
  const [account] = await provider.request({ method: "eth_requestAccounts" });
  if (!account) throw new Shown("Your wallet did not share an address. Unlock it and try again.");
  const from = getAddress(account);
  await useTestnet(provider);
  const [price, wanted, balance] = await Promise.all([
    pub.getGasPrice(),
    pub.estimateContractGas({ ...list(sealed), account: from }),
    pub.getBalance({ address: from }),
  ]);
  const roomy = (wanted * 115n) / 100n, gas = roomy > GAS_CAP ? GAS_CAP : roomy;
  if (balance < gas * price) throw new Shown(`The fee is up to ${round(gas * price)} test BNB and this wallet holds ${round(balance)}. Add some test BNB, then send again.`);
  const hash = await walletOf(provider, from).writeContract({ ...list(sealed), gas });
  return { hash, from };
}
const round = (wei: bigint) => String(Number(Number(formatEther(wei)).toPrecision(2)));

/** Thrown when the transaction is known not to have delivered the list. */
export class Lost extends Shown {}

export async function arrived(hash: Hex, from: Hex): Promise<Receipt> {
  let cancelled = false;
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 90_000, onReplaced: (r) => { cancelled = r.reason !== "repriced"; } }).catch((e) => {
    if (e instanceof WaitForTransactionReceiptTimeoutError) throw new Shown("The network has not answered yet. The list may still arrive; look again in a moment.");
    throw e;
  });
  if (cancelled) throw new Lost("You replaced the transaction in your wallet, so the list was not sent.");
  if (receipt.status !== "success") throw new Lost("The transaction failed on the chain, so the list was not taken. You can send it again.");
  const passed = parseEventLogs({ abi, eventName: "Passed", logs: receipt.logs }).find((l) => getAddress(l.address) === getAddress(seat) && l.args.visitor === from);
  // The sealed answer is taken from this transaction, not read later from a node that may lag behind.
  const allowed = parseEventLogs({ abi, eventName: "Allowed", logs: receipt.logs })
    .find((l) => getAddress(l.address) === ACCESS_LIST && getAddress(l.args.caller) === getAddress(seat) && l.args.account === from);
  if (!passed || !allowed) throw new Shown("The transaction is in a block, but it does not show your list.");
  return { hash: receipt.transactionHash, from, block: Number(receipt.blockNumber), gas: Number(receipt.gasUsed), round: passed.args.round, answer: allowed.args.handle };
}

/** The wallet that sent the list, ready to sign. Only that address may open the answer. */
export async function sameWallet(provider: Provider, from: Hex) {
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  if (!accounts.some((a) => getAddress(a) === from)) throw new Shown(`Only the wallet that sent the list can open this answer. Choose ${from.slice(0, 6)}…${from.slice(-4)} in your wallet.`);
  await useTestnet(provider);
  return walletOf(provider, from);
}
