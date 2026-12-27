import type { Provider } from "./chain.ts";

export interface Wallet { id: string; name: string; provider: Provider }

/** The wallets in this browser. Newer ones announce themselves (EIP-6963); older ones only set `window.ethereum`. */
export function watchWallets(found: (wallets: Wallet[]) => void): () => void {
  const all = new Map<string, Wallet>();
  const announce = (event: Event) => {
    const { info, provider } = (event as CustomEvent<{ info?: { rdns?: string; name?: string }; provider?: Provider }>).detail ?? {};
    if (!info?.rdns || !provider) return;
    all.set(info.rdns, { id: info.rdns, name: String(info.name ?? "").slice(0, 24) || "wallet", provider });
    found([...all.values()]);
  };
  window.addEventListener("eip6963:announceProvider", announce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const late = setTimeout(() => {
    const old = (window as { ethereum?: Provider }).ethereum;
    if (!all.size && old) found([{ id: "injected", name: "my wallet", provider: old }]);
  }, 400);
  return () => { window.removeEventListener("eip6963:announceProvider", announce); clearTimeout(late); };
}
