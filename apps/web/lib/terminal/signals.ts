import { atrPct, ema, macd, rsi, vwap } from "./indicators";
import { RANGE_ENTRY, REBOUND, TREND_EFFICIENCY } from "./rules";
import type { Candle } from "./types";

export const BAR = 900_000;
/** Bars needed before a score means anything. */
export const WARMUP = 60;

export type Regime = "up" | "down" | "range";

/** Numbers behind a score. All distances are in units of ATR, so calm and wild tokens compare. */
export type Features = {
  close: number;
  trend: number;
  momentum: number;
  breakout: number;
  vwapGap: number;
  rsi: number;
  atr: number;
  /** Last hour's volume against the usual hour of the past day. */
  volume: number;
  high: number;
  low: number;
  /** Trend or sideways, from how straight the last 8 hours were. */
  regime: Regime;
  /** Average of the last 20 closes and the distance to it in standard deviations. */
  mean: number;
  deviation: number;
  score: number;
  /** Fall over the last 4 hours in usual deviations of the past 4 days, or null while there is too little history. */
  drop: number | null;
  /** The candle closed a full hour. The rebound rule was tested on hourly closes only. */
  hour: boolean;
};

const squash = (x: number) => Math.tanh(x);

/** Four-hour log return against its usual size, from 96 hourly steps that end at this candle. */
function dropAt(close: number[], i: number): number | null {
  if (i < 384) return null;
  let sum = 0;
  let squares = 0;
  for (let k = 0; k < 96; k++) {
    const r = Math.log(close[i - 4 * k] / close[i - 4 * k - 4]);
    sum += r;
    squares += r * r;
  }
  const sd = Math.sqrt(Math.max(0, squares / 96 - (sum / 96) ** 2));
  return sd > 1e-9 ? Math.log(close[i] / close[i - 16]) / (sd * 2) : null;
}

/** Scores every closed bar from that bar and earlier ones only, so a backtest cannot see the future. */
export function analyse(cs: Candle[]): (Features | null)[] {
  const close = cs.map((c) => c.c);
  const e9 = ema(close, 9);
  const e21 = ema(close, 21);
  const e55 = ema(close, 55);
  const m = macd(close);
  const r = rsi(close);
  const vw = vwap(cs, 96);
  const atr = atrPct(cs);
  return cs.map((c, i) => {
    if (i < WARMUP) return null;
    const a = Math.max(atr[i]!, 0.0004);
    const unit = a * c.c;
    let high = 0;
    let low = Infinity;
    for (let k = i - 24; k < i; k++) {
      high = Math.max(high, cs[k].h);
      low = Math.min(low, cs[k].l);
    }
    let hour = 0;
    let day = 0;
    const span = Math.min(i, 96);
    for (let k = 0; k < span; k++) {
      day += cs[i - k].v;
      if (k < 4) hour += cs[i - k].v;
    }
    let path = 0;
    for (let k = i - 31; k <= i; k++) path += Math.abs(close[k] - close[k - 1]);
    const move = c.c - close[i - 32];
    const regime: Regime = path > 0 && Math.abs(move) / path >= TREND_EFFICIENCY ? (move > 0 ? "up" : "down") : "range";
    const last = close.slice(i - 19, i + 1);
    const mean = last.reduce((x, y) => x + y, 0) / 20;
    const sd = Math.sqrt(last.reduce((x, y) => x + (y - mean) ** 2, 0) / 20);
    const deviation = sd > mean * 1e-9 ? (c.c - mean) / sd : 0;
    const volume = day > 0 ? hour / ((day * 4) / span) : 0;
    const trend = (0.5 * (e9[i]! - e21[i]!) + 0.5 * (e21[i]! - e55[i]!)) / unit;
    const momentum = m.hist[i]! / unit;
    const breakout = (c.c - high) / unit;
    const vwapGap = (c.c - vw[i]!) / unit;
    const hot = Math.max(0, r[i]! - 74) * 1.1 + Math.max(0, vwapGap - 6) * 2;
    const raw = 50 + 16 * squash(trend * 0.8) + 12 * squash(momentum * 2.5) + 10 * squash(breakout * 0.6 + 0.6) + 8 * squash(vwapGap * 0.3) + 5 * squash((volume - 1) * 0.8) * Math.sign(trend) - hot;
    return { close: c.c, trend, momentum, breakout, vwapGap, rsi: r[i]!, atr: a, volume, high, low, regime, mean, deviation, score: Math.round(Math.max(0, Math.min(100, raw))), drop: dropAt(close, i), hour: (c.t + BAR) % 3_600_000 === 0 };
  });
}

/** A sideways market that has dropped to its lower edge. Never true in a trend. */
export const cheapInRange = (f: Features) => f.regime === "range" && f.deviation <= -RANGE_ENTRY.deviations && f.rsi < RANGE_ENTRY.rsi;

/** A fall sharp enough for the rebound rule. */
export const fell = (f: Features) => f.drop !== null && f.drop <= -REBOUND.drop;

/** A rise as sharp as `fell` is a fall: the mirror signal for the short rule. `drop` is symmetric. */
export const rose = (f: Features) => f.drop !== null && f.drop >= REBOUND.drop;

export type ReasonCode = "sharp_fall" | "range_low" | "trend_up" | "momentum_up" | "breakout" | "volume" | "above_vwap" | "hot" | "trend_down" | "flat";

/** The strongest facts behind a score, in plain categories the interface can translate. */
export function reasons(f: Features): ReasonCode[] {
  const out: ReasonCode[] = [...(fell(f) ? ["sharp_fall" as const] : []), ...(cheapInRange(f) ? ["range_low" as const] : [])];
  if (f.trend > 0.35) out.push("trend_up");
  if (f.trend < -0.35) out.push("trend_down");
  if (f.breakout > 0) out.push("breakout");
  if (f.momentum > 0.08) out.push("momentum_up");
  if (f.volume > 1.5) out.push("volume");
  if (f.vwapGap > 0.5) out.push("above_vwap");
  if (f.rsi > 74) out.push("hot");
  return out.length ? out.slice(0, 4) : ["flat"];
}
