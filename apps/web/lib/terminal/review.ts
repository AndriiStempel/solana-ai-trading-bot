import { NETWORK_FEE_USD } from "./fills";
import * as engine from "./engine";
import type { Closed, Market, State } from "./engine";

/** What the two fills cost against the prices on screen, plus network fees. */
export const tradeCosts = (c: Closed) => c.units * (c.entry - c.quoted + (c.exitQuoted - c.exit)) + 2 * NETWORK_FEE_USD;

export type Parts = { costs: number; market: number; own: number };
export type Verdict = "won" | "market" | "costs" | "early" | "pick";

/**
 * Splits a result into three. Market is what the same money would have made in SOL over the same hours.
 * The rest, after costs, is the bot's own doing: which pair, when, and where the exits were.
 */
export function split(c: Closed): Parts {
  const costs = -tradeCosts(c);
  const market = c.sol > 0 ? c.cost * (c.solExit / c.sol - 1) : 0;
  return { costs, market, own: c.pnl - costs - market };
}

/** The largest reason for a loss. An exit is called early when the price reached the target within 4 hours of it. */
export function verdict(c: Closed): Verdict {
  if (c.pnl > 0) return "won";
  if (c.reason !== "take" && c.highAfter >= c.take) return "early";
  const { costs, market, own } = split(c);
  return market <= costs && market <= own ? "market" : costs <= own ? "costs" : "pick";
}

export function review(closed: Closed[]) {
  const total: Parts = { costs: 0, market: 0, own: 0 };
  const count: Record<Verdict, number> = { won: 0, market: 0, costs: 0, early: 0, pick: 0 };
  for (const c of closed) {
    const p = split(c);
    total.costs += p.costs;
    total.market += p.market;
    total.own += p.own;
    count[verdict(c)]++;
  }
  return { total, count };
}

/**
 * The account after every token drops by the same share.
 * `stops`: each stop fires at its price. `gap`: the price jumps over the stops and selling costs three times the usual.
 */
export function stress(s: State, m: Market, drop = 0.2) {
  const before = engine.equity(s, m);
  if (!s.vault) return { before, stops: before, gap: before };
  const free = s.vault.USDC + s.vault.SOL * m.solPrice * (1 - drop);
  let stops = free;
  let gap = free;
  for (const p of s.positions) {
    const q = m.quote(p.mint);
    const price = q?.price ?? p.entry;
    const low = price * (1 - drop);
    const cost = (x: number) => Math.min(0.95, q?.impact("sell", p.units * x) ?? 0.01);
    const out = Math.max(low, Math.min(price, p.stop));
    stops += p.units * out * (1 - cost(out));
    gap += p.units * low * (1 - Math.min(0.95, 3 * cost(low)));
  }
  return { before, stops, gap };
}
