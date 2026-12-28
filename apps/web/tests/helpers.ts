import * as engine from "@/lib/terminal/engine";
import type { Features, Regime } from "@/lib/terminal/signals";
import type { Candle, Kind, Pair } from "@/lib/terminal/types";

export const NOW = Date.UTC(2026, 11, 20, 12);
export const features = (over: Partial<Features> = {}): Features => ({ close: 100, trend: 1, momentum: 0.2, breakout: 0.5, vwapGap: 1, rsi: 60, atr: 0.004, volume: 2, high: 101, low: 95, regime: "up", mean: 99, deviation: 1, score: 80, drop: null, hour: true, ...over });

export type Fake = { price: number; at?: number; liq?: number; block?: string | null; kind?: Kind; features?: Features | null; cost?: number };
export const market = (prices: Record<string, Partial<Fake>>, now = NOW, regime: Regime | null = "up"): engine.Market => ({
  now,
  solPrice: 100,
  regime,
  quote: (mint) => {
    const q = prices[mint];
    if (!q) return null;
    return { sym: mint, price: q.price ?? 100, at: q.at ?? now, liq: q.liq ?? 1_000_000, block: (q.block as never) ?? null, kind: q.kind ?? "meme", features: q.features === undefined ? features() : q.features, impact: () => q.cost ?? 0.001 };
  },
});
export const buy = (mint: string, over: Partial<engine.Proposal> = {}): engine.Proposal => ({ mint, action: "buy", strategy: "trend", entry: 100, stop: 97, take: 106, sizeUsd: 500, confidence: 0.8, codes: ["trend_up"], against: ["ordinary"], ...over });
export const funded = (usdc = 5_000) => ({ ...engine.deposit(engine.emptyState(), "USDC", usdc, market({})), running: true, limits: engine.SIX_LIMITS });

export const pair = (mint: string, over: Partial<Pair> = {}): Pair => ({ mint, sym: mint, name: mint, decimals: 6, kind: "meme", price: 1, ch1h: 0, ch24h: 0, vol24h: 1e6, buy1h: 0.5, liq: 1e6, holders: 1000, organic: 50, topHolders: 10, block: null, ...over });

/** Repeatable random walk of 15-minute candles. */
export function walk(n: number, seed = 7, start = 1, drift = 0): Candle[] {
  let x = seed;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  let c = start;
  return Array.from({ length: n }, (_, i) => {
    const o = c;
    c = o * (1 + (rnd() - 0.5) * 0.02 + drift);
    return { t: i * 900_000, o, h: Math.max(o, c) * (1 + rnd() * 0.004), l: Math.min(o, c) * (1 - rnd() * 0.004), c, v: 100 + Math.round(rnd() * 900) };
  });
}
