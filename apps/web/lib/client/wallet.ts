import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";

/**
 * Connects a real wallet for viewing: only the address is asked for here, and nothing could see a seed phrase.
 * Signatures are requested in one place only, lib/vault/devnet.ts, and only for the test network.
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

/** Every request this site makes to a wallet, kept only in this browser. */
export type Asked = { t: number; wallet: string; kind: "connect" | "reconnect" | "disconnect" | "sign"; ok: boolean };
const LOG = "tradbot-wallet-log-v1";
export function walletLog(): Asked[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOG) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export async function logged<R>(w: Wallet, kind: Asked["kind"], run: () => Promise<R>, ok: (r: R) => boolean = () => true): Promise<R> {
  const note = (good: boolean) => {
    try {
      localStorage.setItem(LOG, JSON.stringify([{ t: Date.now(), wallet: w.name.slice(0, 40), kind, ok: good }, ...walletLog()].slice(0, 30)));
    } catch {
      /* Storage is off: the request still works, only the log is lost. */
    }
  };
  try {
    const r = await run();
    note(ok(r));
    return r;
  } catch (e) {
    note(false);
    throw e;
  }
}

export const connect = (w: Wallet, silent = false): Promise<string | null> =>
  logged(w, silent ? "reconnect" : "connect", async () => (await feature<ConnectFeature>(w, "standard:connect")!.connect(silent ? { silent } : undefined)).accounts[0]?.address ?? null, (a) => !!a);
export const disconnect = (w: Wallet) => logged(w, "disconnect", async () => feature<DisconnectFeature>(w, "standard:disconnect")?.disconnect());
export const onAccount = (w: Wallet, fn: (address: string | null) => void) => feature<EventsFeature>(w, "standard:events")?.on("change", (p) => p.accounts && fn(p.accounts[0]?.address ?? null)) ?? (() => {});

export type Balance = { SOL: number; USDC: number };
export async function balance(address: string): Promise<Balance> {
  const res = await fetch(`/api/balance?address=${address}`);
  if (!res.ok) throw new Error("balance");
  return (await res.json()) as Balance;
}
/** Opens this page inside Phantom's own browser, where the wallet is available on a phone. */
export const phantomLink = () => `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`;
