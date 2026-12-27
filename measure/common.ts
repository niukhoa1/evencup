// Shared by every script in this folder, local or live: addresses, contract files and the Zama SDK. Has no side effects.
import { existsSync, readFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet as zama } from "@zama-fhe/sdk/chains";
import { createPublicClient, createWalletClient, http, parseAbi, type Account, type Address, type Hex } from "viem";
import { bscTestnet as chain } from "viem/chains";

export { chain, zama };
export const FORK = "http://127.0.0.1:8597";
export const LIVE = "https://bsc-testnet-rpc.publicnode.com";
/** LIVE forgets a transaction after about 75 minutes. BNB Chain's own endpoint keeps it, but gives no logs. */
export const HISTORY = process.env.BSC_TESTNET_RPC ?? "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
export const CUSDC: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";
export const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
export const UNIT = 100_000_000n;
export const WITHDRAWAL = 96n * UNIT;
export const TX_GAS_CAP = 16_777_216n;

const artifact = (name: string) => {
  const path = new URL(`../contracts/out/${name}.sol/${name}.json`, import.meta.url);
  if (!existsSync(path)) throw new Error("build the contracts first: npm ci --legacy-peer-deps --ignore-scripts && forge build, in the contracts folder");
  const a = JSON.parse(readFileSync(path, "utf8"));
  return { abi: a.abi, bytecode: a.bytecode.object as Hex };
};
export const Cup = artifact("Evencup"), Vault = artifact("PayoutVault"), Seat = artifact("PracticeSeat");
export const erc20 = parseAbi([
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)",
]);

const live = createPublicClient({ chain, transport: http(LIVE) });
/** `workers`: how many lists can be encrypted at the same time. Only a local account can open values. */
export async function sdkFor(user: Address | Account, workers = 1) {
  return new ZamaSDK(createConfig({
    chains: [{ ...zama, network: LIVE } as any], publicClient: live as any,
    walletClient: createWalletClient({ chain, transport: http(LIVE), account: user }),
    relayers: { [zama.id]: node({ poolSize: workers, timeout: 5 * 60_000 } as any) } as any, storage: memoryStorage, telemetry: "off",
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
