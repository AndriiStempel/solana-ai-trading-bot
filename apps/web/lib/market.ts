import type { Sym, Tradable } from "./tokens";

/**
 * Demo market. A price is a pure function of time, so candles, the live tick, the trade history
 * and a page reload always agree without a server. These are invented prices, not quotes.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const OCTAVES: [period: number, amplitude: number][] = [
  [23 * DAY, 0.2],
  [6 * DAY, 0.1],
  [1.6 * DAY, 0.045],
  [9 * HOUR, 0.022],
  [2.3 * HOUR, 0.011],
  [31 * 60_000, 0.005],
  [6 * 60_000, 0.0022],
  [47_000, 0.0009],
  [5_000, 0.0004],
];
const BASE: Record<Tradable, { price: number; seed: number; vol: number }> = {
  SOL: { price: 150, seed: 11, vol: 0.8 },
  JUP: { price: 0.62, seed: 211, vol: 1.15 },
  JTO: { price: 2.1, seed: 412, vol: 1.2 },
  PYTH: { price: 0.18, seed: 613, vol: 1.3 },
};

/** Deterministic hash of (seed, index) to [0, 1). */
export function hash(seed: number, index: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(index | 0, 0xc2b2ae35);
  h ^= Math.imul(Math.floor(index / 4294967296) | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function noise(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return (hash(seed, i) * (1 - u) + hash(seed, i + 1) * u) * 2 - 1;
}

export function priceAt(sym: Sym, t: number): number {
  if (sym === "USDC") return 1;
  const { price, seed, vol } = BASE[sym];
  let log = 0;
  OCTAVES.forEach(([period, amplitude], k) => {
    log += amplitude * noise(seed + k * 17, t / period);
  });
  return price * Math.exp(log * vol);
}

export type Timeframe = "15m" | "1h" | "4h" | "1d";
export const TF_MS: Record<Timeframe, number> = { "15m": HOUR / 4, "1h": HOUR, "4h": 4 * HOUR, "1d": DAY };
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

function candle(sym: Tradable, start: number, size: number, now: number): Candle {
  const end = Math.min(start + size, now);
  const o = priceAt(sym, start);
  const c = priceAt(sym, end);
  let h = Math.max(o, c);
  let l = Math.min(o, c);
  for (let i = 1; i < 8; i++) {
    const p = priceAt(sym, start + ((end - start) * i) / 8);
    h = Math.max(h, p);
    l = Math.min(l, p);
  }
  const share = (end - start) / size;
  const v = (0.4 + hash(BASE[sym].seed + 5, Math.floor(start / size)) + ((h - l) / o) * 40) * share * (size / HOUR) * 90_000;
  return { t: start, o, h, l, c, v };
}

/** The latest `count` candles; the last one is still forming. */
export function candles(sym: Tradable, tf: Timeframe, count: number, now: number): Candle[] {
  const size = TF_MS[tf];
  const last = Math.floor(now / size) * size;
  return Array.from({ length: count }, (_, i) => candle(sym, last - (count - 1 - i) * size, size, now));
}

export const change24h = (sym: Tradable, now: number) => priceAt(sym, now) / priceAt(sym, now - DAY) - 1;

export function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  let prev = 0;
  let sum = 0;
  return values.map((v, i) => {
    if (i < period - 1) {
      sum += v;
      return null;
    }
    prev = i === period - 1 ? (sum + v) / period : v * k + prev * (1 - k);
    return prev;
  });
}

/** Wilder's RSI. */
export function rsi(values: number[], period = 14): (number | null)[] {
  let gain = 0;
  let loss = 0;
  return values.map((v, i) => {
    if (i === 0) return null;
    const d = v - values[i - 1];
    if (i <= period) {
      gain += Math.max(d, 0) / period;
      loss += Math.max(-d, 0) / period;
      if (i < period) return null;
    } else {
      gain = (gain * (period - 1) + Math.max(d, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    }
    return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  });
}

export type Signals = { price: number; ema20: number; ema50: number; rsi: number; atrPct: number };

export function signals(sym: Tradable, now: number): Signals {
  const cs = candles(sym, "1h", 90, now);
  const closes = cs.map((c) => c.c);
  const last = closes.length - 1;
  const atr = cs.slice(-14).reduce((a, c) => a + (c.h - c.l), 0) / 14;
  return {
    price: closes[last],
    ema20: ema(closes, 20)[last]!,
    ema50: ema(closes, 50)[last]!,
    rsi: rsi(closes)[last]!,
    atrPct: atr / closes[last],
  };
}
