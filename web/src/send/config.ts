import data from "../data/practice.json" with { type: "json" };

export type Hex = `0x${string}`;
export interface Practice { season: Hex; seat: Hex; rpc: string }

export const PUBLIC_RPC = "https://bsc-testnet-rpc.publicnode.com";
export const EXPLORER = "https://testnet.bscscan.com";
/** Zama's access list on BSC testnet. It writes down who may open which sealed value. */
export const ACCESS_LIST = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";
export const CARDS = 64, SEATS = 32;

/** The season that anybody may try. Empty until it is open; `measure/practice.ts` writes the file. */
export function practiceFrom(file: unknown, env: { VITE_RPC?: string; VITE_SEASON?: string; VITE_SEAT?: string }): Practice | null {
  const from = env.VITE_SEASON ? { season: env.VITE_SEASON, seat: env.VITE_SEAT } : (file as { season: string; seat: string } | null);
  if (!from) return null;
  for (const address of [from.season, from.seat]) if (!/^0x[0-9a-fA-F]{40}$/.test(address ?? "")) throw new Error("the practice season needs two addresses");
  return { season: from.season as Hex, seat: from.seat as Hex, rpc: env.VITE_RPC ?? PUBLIC_RPC };
}
export const practice = practiceFrom(data, import.meta.env ?? {});
