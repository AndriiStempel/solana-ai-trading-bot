import type { Candle } from "./types";

export type Track = (number | null)[];

export function ema(values: number[], period: number): Track {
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
export function rsi(values: number[], period = 14): Track {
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
    if (gain + loss === 0) return 50;
    return (100 * gain) / (gain + loss);
  });
}

export function macd(values: number[]): { line: Track; signal: Track; hist: Track } {
  const fast = ema(values, 12);
  const slow = ema(values, 26);
  const line = values.map((_, i) => (fast[i] === null || slow[i] === null ? null : fast[i]! - slow[i]!));
  const from = line.findIndex((v) => v !== null);
  const tail = from < 0 ? [] : ema(line.slice(from) as number[], 9);
  const signal = line.map((_, i) => (from < 0 || i < from ? null : tail[i - from]));
  return { line, signal, hist: line.map((v, i) => (v === null || signal[i] === null ? null : v - signal[i]!)) };
}

/** Rolling VWAP over the last `bars` candles. */
export function vwap(cs: Candle[], bars: number): Track {
  let pv = 0;
  let vol = 0;
  return cs.map((c, i) => {
    const add = (x: Candle, sign: number) => {
      pv += (sign * (x.h + x.l + x.c) * x.v) / 3;
      vol += sign * x.v;
    };
    add(c, 1);
    if (i >= bars) add(cs[i - bars], -1);
    return vol > 1e-6 ? pv / vol : c.c;
  });
}

/** Average true range as a share of price. */
export function atrPct(cs: Candle[], period = 14): Track {
  let avg = 0;
  return cs.map((c, i) => {
    const prev = i ? cs[i - 1].c : c.o;
    const tr = (Math.max(c.h, prev) - Math.min(c.l, prev)) / c.c;
    avg = i < period ? avg + tr / period : (avg * (period - 1) + tr) / period;
    return i < period - 1 ? null : avg;
  });
}

/**
 * Drops broken prints: prices that are not positive, and jumps of more than 20 times that the very next candles undo.
 * A real crash stays, because the price does not come back.
 */
export function clean(cs: Candle[]): Candle[] {
  const far = (a: number, b: number) => a / b > 20 || b / a > 20;
  const out: Candle[] = [];
  cs.forEach((c, i) => {
    if (![c.o, c.h, c.l, c.c].every((x) => x > 0 && Number.isFinite(x))) return;
    const last = out[out.length - 1]?.c;
    if (last && far(c.c, last) && cs.slice(i + 1, i + 4).some((n) => n.c > 0 && !far(n.c, last))) return;
    out.push({ ...c, h: Math.min(c.h, Math.max(c.o, c.c) * 20), l: Math.max(c.l, Math.min(c.o, c.c) / 20) });
  });
  return out;
}

/** GeckoTerminal leaves out candles without trades. Price stood still then, so flat candles fill the gaps. */
export function fillGaps(cs: Candle[], size: number, end?: number): Candle[] {
  const out: Candle[] = [];
  for (const c of cs) {
    let last = out[out.length - 1];
    while (last && last.t + size < c.t) out.push((last = { t: last.t + size, o: last.c, h: last.c, l: last.c, c: last.c, v: 0 }));
    if (!last || c.t > last.t) out.push(c);
  }
  for (let last = out[out.length - 1]; end !== undefined && last && last.t + size <= end; ) out.push((last = { t: last.t + size, o: last.c, h: last.c, l: last.c, c: last.c, v: 0 }));
  return out;
}

export function aggregate(cs: Candle[], size: number): Candle[] {
  const out: Candle[] = [];
  for (const c of cs) {
    const t = Math.floor(c.t / size) * size;
    const last = out[out.length - 1];
    if (last?.t === t) {
      last.h = Math.max(last.h, c.h);
      last.l = Math.min(last.l, c.l);
      last.c = c.c;
      last.v += c.v;
    } else out.push({ ...c, t });
  }
  return out;
}
