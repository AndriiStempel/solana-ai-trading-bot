import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";

/**
 * Connects a real wallet for viewing. The app asks only for the address: there is no call here that
 * could request a signature, and none that could see a seed phrase.
 */
type ConnectFeature = { connect(input?: { silent?: boolean }): Promise<{ accounts: readonly { address: string }[] }> };
type DisconnectFeature = { disconnect(): Promise<void> };
type EventsFeature = { on(event: "change", fn: (p: { accounts?: readonly { address: string }[] }) => void): () => void };

const feature = <F>(w: Wallet, name: string) => w.features[name as `${string}:${string}`] as F | undefined;

export function solanaWallets(): Wallet[] {
  return getWallets().get().filter((w) => w.chains.some((c) => c.startsWith("solana:")) && feature(w, "standard:connect")).sort((a, b) => Number(b.name === "Phantom") - Number(a.name === "Phantom"));
}
export const onWallets = (fn: () => void) => {
  const api = getWallets();
  const off = [api.on("register", fn), api.on("unregister", fn)];
  return () => off.forEach((f) => f());
};

export async function connect(w: Wallet, silent = false): Promise<string | null> {
  const { accounts } = await feature<ConnectFeature>(w, "standard:connect")!.connect(silent ? { silent } : undefined);
  return accounts[0]?.address ?? null;
}
export const disconnect = (w: Wallet) => feature<DisconnectFeature>(w, "standard:disconnect")?.disconnect() ?? Promise.resolve();
export const onAccount = (w: Wallet, fn: (address: string | null) => void) => feature<EventsFeature>(w, "standard:events")?.on("change", (p) => p.accounts && fn(p.accounts[0]?.address ?? null)) ?? (() => {});

export type Balance = { SOL: number; USDC: number };
export async function balance(address: string): Promise<Balance> {
  const res = await fetch(`/api/balance?address=${address}`);
  if (!res.ok) throw new Error("balance");
  return (await res.json()) as Balance;
}
/** Opens this page inside Phantom's own browser, where the wallet is available on a phone. */
export const phantomLink = () => `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`;
