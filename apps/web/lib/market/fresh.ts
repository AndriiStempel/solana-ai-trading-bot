import { clean, fetchRecent, fetchTokens, type JupToken } from "./jupiter";

/** Known signs of a scam, in the order of how bad they are. */
export type Sign = "flagged" | "mint" | "freeze" | "holders" | "serial" | "creator" | "thin";
export type Coin = {
  mint: string;
  sym: string;
  name: string;
  launchpad: string;
  created: number;
  liq: number;
  /** Tokens made by the same creator, this one included. */
  made: number | null;
  signs: Sign[];
  /** Trades of the last five minutes. */
  trades: { buys: number; sells: number };
  /** Part of the group that is followed from the start to see how it ends. */
  followed: boolean;
  /** First price seen here, and the latest one. */
  first: { v: number; at: number } | null;
  last: { v: number; at: number } | null;
};

/** A creator with this many tokens turns them out in series. */
export const SERIAL = 10;
/** Coins younger than this say nothing about how it ends. */
export const SETTLED_MS = 10 * 60_000;
/** New coins come by the dozen each minute, so the list shows the newest and a fixed group is followed to the end. */
const NEWEST = 40;
const GROUP = 60;
const FOLLOW_MS = 60 * 60_000;
/** Fewer trades than this in five minutes say nothing about the mood. */
export const QUIET = 20;

export function signs(t: JupToken): Sign[] {
  const a = t.audit ?? {};
  const out: Sign[] = [];
  if (a.isSus) out.push("flagged");
  if (!a.mintAuthorityDisabled) out.push("mint");
  if (!a.freezeAuthorityDisabled) out.push("freeze");
  if ((a.topHoldersPercentage ?? 0) > 60) out.push("holders");
  if ((a.devMints ?? 0) >= SERIAL) out.push("serial");
  if ((a.devBalancePercentage ?? 0) > 5) out.push("creator");
  if ((t.liquidity ?? 0) < 100_000) out.push("thin");
  return out;
}

/** Adds newly created coins to the ones already watched and brings the known ones up to date. */
export function merge(old: Coin[], tokens: JupToken[], now: number): Coin[] {
  const by = new Map(old.filter((c) => !c.followed || now - c.first!.at < FOLLOW_MS).map((c) => [c.mint, c]));
  let group = [...by.values()].filter((c) => c.followed).length;
  for (const t of tokens) {
    const was = by.get(t.id);
    const price = t.usdPrice ? { v: t.usdPrice, at: now } : null;
    const created = Date.parse(t.firstPool?.createdAt ?? "") || was?.created || now;
    const followed = was?.followed || (!was && !!price && group < GROUP);
    if (followed && !was) group++;
    by.set(t.id, { followed, mint: t.id, sym: clean(t.symbol, 12) || t.id.slice(0, 4), name: clean(t.name, 32), launchpad: clean(t.launchpad ?? "", 20), created, liq: t.liquidity ?? 0, made: t.audit?.devMints ?? null, signs: signs(t), trades: { buys: t.stats5m?.numBuys ?? 0, sells: t.stats5m?.numSells ?? 0 }, first: was?.first ?? price, last: price ?? was?.last ?? null });
  }
  const all = [...by.values()].sort((a, b) => b.created - a.created);
  return all.filter((c, i) => i < NEWEST || c.followed);
}

/** How the coins watched for long enough have done since they were first seen here. */
export function outcome(coins: Coin[], now: number) {
  const seen = coins.filter((c) => c.followed && c.first && c.last && now - c.first.at >= SETTLED_MS);
  const change = (c: Coin) => c.last!.v / c.first!.v - 1;
  return { seen: seen.length, halved: seen.filter((c) => change(c) <= -0.5).length, doubled: seen.filter((c) => change(c) >= 1).length };
}

/* Kept while the tab is open, so going to another page does not lose the coins. */
let coins: Coin[] = [];
let round = 0;
export const watched = () => coins;
/** New coins every time, and fresh prices of the ones already here every other time. */
export async function refresh(): Promise<Coin[]> {
  const fresh = await fetchRecent();
  coins = merge(coins, fresh, Date.now());
  const rest = coins.filter((c) => c.followed).map((c) => c.mint).filter((m) => !fresh.some((t) => t.id === m));
  if (round++ % 2 && rest.length) coins = merge(coins, await fetchTokens(rest), Date.now());
  return coins;
}
