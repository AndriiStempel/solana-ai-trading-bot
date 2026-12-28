import { impact, NETWORK_FEE_USD } from "../terminal/fills";
import type { Depth } from "../terminal/types";
import { clean, fetchDepth, fetchPrices, fetchTokens, fetchYoung, type JupToken } from "./jupiter";
import { fetchSafety, type Safety } from "./rugcheck";

/**
 * A separate virtual account for coins in their first day. It follows the "paper trading desk" rules:
 * six checks before a purchase, one failed or unknown check means no, ten slots, and fixed exits.
 */
export const LAB = {
  start: 1_000, slots: 10, minAge: 5 * 60_000, maxAge: 24 * 3_600_000,
  locked: 0.95, top10: 0.2, tax: 0.05, liq: 20_000, linked: 0.15, quiet: 20,
  stop: 0.2, trail: 0.1, take: 0.4,
};
const RECHECK = 10 * 60_000;
/** A coin nobody can price for this long is written off. */
const GONE = 30 * 60_000;

export const SIX = ["lp", "mint", "top10", "sell", "liq", "bundle"] as const;
export type Six = (typeof SIX)[number];
export type Skip = Six | "quiet" | "falling" | "slots" | "source";
export type Exit = "stop" | "trail" | "take" | "creator" | "fading" | "gone" | "manual";
export type Held = { mint: string; sym: string; decimals: number; units: number; cost: number; entry: number; high: number; price: number; at: number; liq: number; openedAt: number; /** Share of all coins the creator held at purchase, in percent. */ dev: number | null };
export type Sold = Held & { exit: number; pnl: number; closedAt: number; reason: Exit };
export type Note = { t: number; mint: string; sym: string; skip: Skip | null };
export type LabState = { v: 1; startedAt: number; running: boolean; cash: number; open: Held[]; closed: Sold[]; notes: Note[]; checked: number };

export const labValue = (s: LabState) => s.cash + s.open.reduce((a, p) => a + p.units * p.price, 0);

/** The first check that fails, in the fixed order. Unknown counts as failed. `sellTax` is what a test sale loses. */
export function sixChecks(x: Safety, sellTax: number | null, liq: number | null): Six | null {
  const ok: Record<Six, boolean> = {
    lp: x.locked !== null && x.locked >= LAB.locked,
    mint: x.mintOff === true,
    top10: x.top10 !== null && x.top10 < LAB.top10,
    sell: x.tax !== null && x.tax < LAB.tax && sellTax !== null && sellTax < LAB.tax,
    liq: liq !== null && liq > LAB.liq,
    bundle: x.linked !== null && x.linked < LAB.linked,
  };
  return SIX.find((k) => !ok[k]) ?? null;
}

/** Why a coin must be sold now, or null to hold. `token` is missing when only the price is fresh. */
export function exitReason(p: Held, price: number, token?: JupToken): Exit | null {
  if (price <= p.entry * (1 - LAB.stop)) return "stop";
  if (price >= p.entry * (1 + LAB.take)) return "take";
  if (price <= Math.max(p.high, price) * (1 - LAB.trail)) return "trail";
  if (!token) return null;
  /* The source often leaves the figure out, and that says nothing. */
  const dev = token.audit?.devBalancePercentage;
  if (p.dev !== null && dev !== undefined && dev < p.dev * 0.9) return "creator";
  const s = token.stats5m;
  if (s && (s.priceChange ?? 0) < 0 && (s.sellVolume ?? 0) > (s.buyVolume ?? 0)) return "fading";
  return null;
}

export const SOURCES = { young: fetchYoung, safety: fetchSafety, depth: fetchDepth as (p: { mint: string; decimals: number; price: number }, sizes: number[]) => Promise<Depth>, prices: fetchPrices, tokens: fetchTokens };
type Sources = typeof SOURCES;
const KEY = "tradbot-lab-v1";

export class Lab {
  state: LabState | null = null;
  private halted = false;
  private seen = new Map<string, number>();
  private round = 0;
  private looked = 0;
  private scanned = 0;
  private watched = 0;
  /** Since when a coin has had no price during this visit. */
  private missing = new Map<string, number>();

  constructor(private changed: () => void = () => {}, private src: Sources = SOURCES, private box: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage) {
    try {
      const s = JSON.parse(box.getItem(KEY) ?? "null") as LabState | null;
      if (s?.v === 1 && Array.isArray(s.open)) this.state = s;
    } catch {
      /* A damaged account starts again. */
    }
  }
  private set(s: LabState | null) {
    if (this.halted) return;
    this.state = s;
    try {
      if (s) this.box.setItem(KEY, JSON.stringify(s));
      else this.box.removeItem(KEY);
    } catch {
      /* Without storage the account lasts until the page closes. */
    }
    this.changed();
  }
  halt() {
    this.halted = true;
  }
  start(now = Date.now()) {
    this.set(this.state ? { ...this.state, running: true } : { v: 1, startedAt: now, running: true, cash: LAB.start, open: [], closed: [], notes: [], checked: 0 });
  }
  pause() {
    if (this.state) this.set({ ...this.state, running: false });
  }
  reset() {
    this.seen.clear();
    this.set(null);
  }

  /** Looks for coins to buy: at most two get the full checks each time, which keeps the free sources happy. */
  async scan(now = Date.now()) {
    /* Once a minute; after a refused call it asks again sooner. */
    if (!this.state?.running || now - this.scanned < 55_000) return;
    const age = (t: JupToken) => now - Date.parse(t.firstPool?.createdAt ?? "");
    const young = await this.src.young(this.round++);
    this.scanned = now;
    const list = young.filter((t) => t.usdPrice && age(t) >= LAB.minAge && age(t) <= LAB.maxAge && now - (this.seen.get(t.id) ?? 0) >= RECHECK && !this.state!.open.some((p) => p.mint === t.id) && !this.state!.closed.some((p) => p.mint === t.id && now - p.closedAt < LAB.maxAge));
    /* Coins with too little liquidity cannot pass, so the full checks go to the others. */
    const deep = list.filter((t) => (t.liquidity ?? 0) > LAB.liq);
    for (const t of deep.slice(0, 2)) await this.judge(t, now);
  }
  private async judge(t: JupToken, now: number) {
    this.seen.set(t.id, now);
    const sym = clean(t.symbol, 12) || t.id.slice(0, 4);
    const note = (skip: Skip | null) => { const s = this.state; if (s) this.set({ ...s, checked: s.checked + 1, notes: [{ t: now, mint: t.id, sym, skip }, ...s.notes].slice(0, 60) }); };
    const size = Math.floor(labValue(this.state!) / LAB.slots);
    let d: Depth;
    let safety: Safety;
    try {
      safety = await this.src.safety(t.id);
      const early = sixChecks({ ...safety }, 0, Infinity);
      if (early && early !== "bundle") return note(early);
      d = await this.src.depth({ mint: t.id, decimals: t.decimals, price: t.usdPrice! }, [size]);
    } catch {
      return note("source");
    }
    const [ask, bid] = [d.asks[0], d.bids[0]];
    const failed = sixChecks(safety, ask && bid ? 1 - bid.price / ask.price : null, t.liquidity ?? null);
    if (failed) return note(failed);
    const s5 = t.stats5m;
    if ((s5?.numBuys ?? 0) + (s5?.numSells ?? 0) < LAB.quiet) return note("quiet");
    if (!((s5?.priceChange ?? 0) > 0)) return note("falling");
    const s = this.state;
    if (!s?.running) return;
    if (s.open.length >= LAB.slots || s.cash < size + NETWORK_FEE_USD) return note("slots");
    const entry = ask.price;
    const held: Held = { mint: t.id, sym, decimals: t.decimals, units: size / entry, cost: size + NETWORK_FEE_USD, entry, high: entry, price: d.mid, at: now, liq: t.liquidity!, openedAt: now, dev: t.audit?.devBalancePercentage ?? null };
    this.set({ ...s, cash: s.cash - held.cost, open: [held, ...s.open] });
    note(null);
  }

  /** Goes through every open coin. Runs whether or not new purchases are allowed. */
  async watch(now = Date.now()) {
    if (!this.state?.open.length) return;
    const mints = this.state.open.map((p) => p.mint);
    /* Only an unbroken watch may write a coin off, so a sleeping laptop starts the count again. */
    if (now - this.watched > 3 * 60_000) this.missing.clear();
    this.watched = now;
    const prices = await this.src.prices(mints);
    /* Trades and the creator's share change slower and are read once a minute. */
    const full = now - this.looked >= 55_000;
    const tokens = full ? await this.src.tokens(mints).catch(() => null) : null;
    if (tokens) this.looked = now;
    for (const mint of mints) {
      const p = this.state?.open.find((x) => x.mint === mint);
      if (!p) continue;
      const price = prices[mint];
      if (!price) {
        const since = this.missing.get(mint) ?? now;
        this.missing.set(mint, since);
        if (now - since >= GONE) this.sell(p, 0, "gone", now);
        continue;
      }
      this.missing.delete(mint);
      const token = tokens?.find((t) => t.id === mint);
      const next = { ...p, price, at: now, high: Math.max(p.high, price), liq: token?.liquidity ?? p.liq };
      this.set({ ...this.state!, open: this.state!.open.map((x) => (x.mint === mint ? next : x)) });
      const why = exitReason(next, price, token);
      if (why) await this.close(next, why, now);
    }
  }
  /** Sells at a real quote for this size; without one, at an estimate from the pool. */
  private async close(p: Held, why: Exit, now: number) {
    const usd = p.units * p.price;
    const bid = (await this.src.depth(p, [usd]).catch(() => null))?.bids[0]?.price;
    this.sell(p, bid ?? p.price * (1 - Math.min(0.95, impact(undefined, "sell", usd, p.liq))), why, now);
  }
  private sell(p: Held, exit: number, reason: Exit, now: number) {
    const s = this.state;
    if (!s?.open.some((x) => x.mint === p.mint)) return;
    const got = Math.max(0, p.units * exit - NETWORK_FEE_USD);
    this.set({ ...s, cash: s.cash + got, open: s.open.filter((x) => x.mint !== p.mint), closed: [{ ...p, exit, pnl: got - p.cost, closedAt: now, reason }, ...s.closed].slice(0, 300) });
  }
  /** False when nothing was sold, as in a tab that another one has replaced. */
  async sellNow(mint: string): Promise<boolean> {
    const p = this.state?.open.find((x) => x.mint === mint);
    if (!p || this.halted) return false;
    await this.close(p, "manual", Date.now());
    return !this.halted;
  }
}
