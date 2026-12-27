// Encrypts in this browser with Zama's SDK, and opens the one answer that belongs to the sender. Several megabytes, so
// it is loaded when the first card is ticked. Nothing is stored: keys and permissions are gone with the page.
import { memoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zama } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { createPublicClient, createWalletClient, http, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { practice, type Hex } from "./config.ts";
import { refusedByOwner, Shown } from "./problem.ts";
import type { Sealed } from "./state.ts";

const { rpc, season, seat } = practice!;
const sdkWith = (walletClient: WalletClient) => new ZamaSDK(createConfig({
  chains: [{ ...zama, network: rpc }],
  publicClient: createPublicClient({ chain: bscTestnet, transport: http(rpc) }),
  walletClient, relayers: { [zama.id]: web({ timeout: 120_000 }) }, storage: memoryStorage, telemetry: "off",
} as unknown as Parameters<typeof createConfig>[0]));

// A sealed list is tied to the season and to the seat that sends it, so no wallet is needed to make one.
const sealer = sdkWith(createWalletClient({ chain: bscTestnet, transport: http(rpc), account: seat }));

let keys: Promise<unknown> | undefined;
/** Fetches Zama's public keys. Safe to call often. */
export const warm = () => (keys ??= sealer.relayer.fetchFheEncryptionKeyBytes().catch((e) => { keys = undefined; throw e; }));

export async function seal(ticks: boolean[]): Promise<Sealed> {
  await warm();
  // Every card gets a sealed yes or no, so the length of the list says nothing.
  const sealed = await sealer.encrypt({ values: ticks.map((value) => ({ type: "ebool" as const, value })), contractAddress: season, userAddress: seat });
  return { ticks: sealed.encryptedValues as Hex[], proof: sealed.inputProof as Hex };
}

/** Opens one yes or no. The wallet signs a permission, which is free and is no transaction. */
export async function open(handle: Hex, wallet: WalletClient): Promise<boolean> {
  const sdk = sdkWith(wallet);
  try {
    await sdk.permits.grantPermit([seat]); // asks once; the loop below never asks again
  } catch (e) {
    if (refusedByOwner(e)) throw e;
    throw new Shown("The permission could not be signed. Check your wallet and your connection, then try again.");
  }
  // Right after a block, Zama's side may not know the new value yet.
  for (const until = Date.now() + 90_000; ;) {
    let value: unknown;
    try {
      value = (await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: seat }]) as Record<Hex, unknown>)[handle];
    } catch (e) {
      if (Date.now() > until) throw e;
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    if (typeof value !== "boolean") throw new Error("the answer is not a yes or a no");
    return value;
  }
}
