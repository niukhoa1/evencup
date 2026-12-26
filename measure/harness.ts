// Shared by the scripts in this folder: a local fork of BSC testnet and unlocked test accounts.
// Nothing is sent to the public chain and no key is needed.
import { createPublicClient, createTestClient, createWalletClient, encodeFunctionData, http, type Address, type Hex } from "viem";
import { FORK, chain } from "./common.ts";

export * from "./common.ts";
export const fork = createPublicClient({ chain, transport: http(FORK, { timeout: 120_000 }) });
export const test = createTestClient({ chain, mode: "anvil", transport: http(FORK, { timeout: 120_000 }) });
export const wallet = createWalletClient({ chain, transport: http(FORK, { timeout: 120_000 }) });

/** The last public block in this fork. Everything after it is local. */
export const forkBlock = await test.request({ method: "anvil_nodeInfo" as any }).then((i: any) => Number(i.forkConfig.forkBlockNumber));

// Addresses without a known key. The fork lets us act for them.
const who = (n: number) => ("0x" + (0xe7e2c000 + n).toString(16).padStart(40, "0")) as Address;
export const deployer = who(1), operator = who(2), sponsor = who(3);
export const charities = [who(11), who(12), who(13), who(14), who(15)]; // the first one is the clinic

export async function send(label: string, from: Address, tx: { to?: Address; data: Hex }) {
  const hash = await wallet.sendTransaction({ account: from, ...tx, gas: 90_000_000n, chain } as any);
  const receipt = await fork.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted`);
  return receipt;
}
export const call = (label: string, from: Address, to: Address, abi: any, functionName: string, args: any[] = []) =>
  send(label, from, { to, data: encodeFunctionData({ abi, functionName, args }) });

await test.setBlockGasLimit({ gasLimit: 100_000_000n });
for (const a of [deployer, operator, sponsor, ...charities]) {
  await test.setBalance({ address: a, value: 10n ** 20n });
  await test.impersonateAccount({ address: a });
}
