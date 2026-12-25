// Shared by the scripts in this folder: a local fork of BSC testnet, unlocked test accounts, the two contracts, and
// encryption with the Zama SDK. Nothing is sent to the public chain and no key is needed.
import { readFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import {
  createPublicClient, createTestClient, createWalletClient, encodeDeployData, encodeFunctionData, http, parseAbi,
  type Address, type Hex,
} from "viem";
import { bscTestnet as chain } from "viem/chains";

export const FORK = "http://127.0.0.1:8597";
const LIVE = "https://bsc-testnet-rpc.publicnode.com";
export const CUSDC: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";
export const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
export const UNIT = 100_000_000n;
export const WITHDRAWAL = 96n * UNIT;
export const TX_GAS_CAP = 16_777_216n;

export const fork = createPublicClient({ chain, transport: http(FORK, { timeout: 120_000 }) });
export const test = createTestClient({ chain, mode: "anvil", transport: http(FORK, { timeout: 120_000 }) });
export const wallet = createWalletClient({ chain, transport: http(FORK, { timeout: 120_000 }) });
const live = createPublicClient({ chain, transport: http(LIVE) });

/** The last public block in this fork. Everything after it is local. */
export const forkBlock = await test.request({ method: "anvil_nodeInfo" as any }).then((i: any) => Number(i.forkConfig.forkBlockNumber));

// Addresses without a known key. The fork lets us act for them.
const who = (n: number) => ("0x" + (0xe7e2c000 + n).toString(16).padStart(40, "0")) as Address;
export const deployer = who(1), operator = who(2), sponsor = who(3);
export const charities = [who(11), who(12), who(13), who(14), who(15)]; // the first one is the clinic

const artifact = (name: string) => {
  const a = JSON.parse(readFileSync(new URL(`../contracts/out/${name}.sol/${name}.json`, import.meta.url), "utf8"));
  return { abi: a.abi, bytecode: a.bytecode.object as Hex };
};
export const Cup = artifact("Evencup"), Vault = artifact("PayoutVault");
export const erc20 = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)"]);

export async function send(label: string, from: Address, tx: { to?: Address; data: Hex }) {
  const hash = await wallet.sendTransaction({ account: from, ...tx, gas: 90_000_000n, chain } as any);
  const receipt = await fork.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted`);
  return receipt;
}
export const call = (label: string, from: Address, to: Address, abi: any, functionName: string, args: any[] = []) =>
  send(label, from, { to, data: encodeFunctionData({ abi, functionName, args }) });

/** `workers`: how many lists can be encrypted at the same time. */
export async function sdkFor(user: Address, workers = 1) {
  return new ZamaSDK(createConfig({
    chains: [{ ...bscTestnet, network: LIVE } as any], publicClient: live as any,
    walletClient: createWalletClient({ chain, transport: http(LIVE), account: user }),
    relayers: { [bscTestnet.id]: node({ poolSize: workers } as any) } as any, storage: memoryStorage, telemetry: "off",
  } as any));
}

export const encryptMs: number[] = [];
export async function encryptList(sdk: ZamaSDK, cup: Address, user: Address, mask: bigint) {
  const values = Array.from({ length: 64 }, (_, h) => ({ type: "ebool" as const, value: ((mask >> BigInt(h)) & 1n) === 1n }));
  const t = performance.now();
  const e: any = await sdk.encrypt({ values, contractAddress: cup, userAddress: user } as any);
  encryptMs.push(Math.round(performance.now() - t));
  return { ticks: e.encryptedValues as Hex[], proof: e.inputProof as Hex };
}

await test.setBlockGasLimit({ gasLimit: 100_000_000n });
for (const a of [deployer, operator, sponsor, ...charities]) {
  await test.setBalance({ address: a, value: 10n ** 20n });
  await test.impersonateAccount({ address: a });
}
