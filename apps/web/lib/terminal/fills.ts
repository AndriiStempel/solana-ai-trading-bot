import type { Depth } from "./types";

/** Solana base fee plus a modest priority fee, in USD. */
export const NETWORK_FEE_USD = 0.01;

/**
 * How far the average fill is from the mid price for a trade of this size, as a share.
 * Jupiter quotes already include pool fees. Without quotes, a constant-product pool with a 0.3% fee is assumed.
 */
export function impact(depth: Depth | null | undefined, side: "buy" | "sell", usd: number, liq: number): number {
  const quotes = side === "buy" ? depth?.asks : depth?.bids;
  if (!depth || !quotes?.length) return 0.003 + usd / Math.max(liq / 2, 1);
  const pts = quotes.map((q) => ({ usd: q.usd, cost: Math.max(0.0001, side === "buy" ? q.price / depth.mid - 1 : 1 - q.price / depth.mid) }));
  if (usd <= pts[0].usd) return pts[0].cost;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    if (usd <= b.usd) return a.cost + ((b.cost - a.cost) * (usd - a.usd)) / (b.usd - a.usd);
  }
  const last = pts[pts.length - 1];
  return Math.max(last.cost, (last.cost * usd) / last.usd);
}

/** Price steps with the dollars a trade needs to move the price that far. Estimated, not an order book. */
export function ladder(depth: Depth | null | undefined, liq: number, side: "buy" | "sell", rows: number): { move: number; usd: number }[] {
  const steps = [0.001, 0.002, 0.004, 0.0075, 0.015, 0.03, 0.06].slice(0, rows);
  return steps.map((move) => {
    let lo = 0;
    let hi = Math.max(liq, 1_000);
    if (impact(depth, side, 1, liq) > move) return { move, usd: 0 };
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (impact(depth, side, mid, liq) <= move) lo = mid;
      else hi = mid;
    }
    return { move, usd: lo };
  });
}
