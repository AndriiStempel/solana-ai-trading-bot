import { clean, fillGaps } from "./indicators";
import { BAR } from "./signals";
import type { Candle, Depth, Pair, Trade } from "./types";

/** Candles as whole-number steps from the previous close, which is about a third of plain JSON. */
type Packed = { t0: number; unit: number; d: number[] };
export type Snapshot = { t: number; pairs: Pair[]; bars: Record<string, Packed>; depth: Record<string, Depth>; trades: Record<string, [t: number, buy: 0 | 1, usd: number, price: number][]> };

export function pack(cs: Candle[]): Packed {
  const unit = Number((cs[0].c / 50_000).toPrecision(3));
  const n = (x: number) => Math.max(1, Math.round(x / unit));
  let prev = 0;
  const d: number[] = [];
  for (const c of cs) {
    const [o, h, l, k] = [n(c.o), n(c.h), n(c.l), n(c.c)];
    d.push(o - prev, k - o, h - Math.max(o, k), Math.min(o, k) - l, Math.round(c.v));
    prev = k;
  }
  return { t0: cs[0].t, unit, d };
}

export function unpack(p: Packed): Candle[] {
  const out: Candle[] = [];
  let prev = 0;
  for (let i = 0; i < p.d.length; i += 5) {
    const o = prev + p.d[i];
    const c = o + p.d[i + 1];
    out.push({ t: p.t0 + (i / 5) * BAR, o: o * p.unit, h: (Math.max(o, c) + p.d[i + 2]) * p.unit, l: (Math.min(o, c) - p.d[i + 3]) * p.unit, c: c * p.unit, v: p.d[i + 4] });
    prev = c;
  }
  return out;
}

export function build(t: number, pairs: Pair[], candles: Record<string, Candle[]>, depth: Record<string, Depth>, trades: Record<string, Trade[]>, keep = 700): Snapshot {
  const end = Math.floor(t / BAR) * BAR - BAR;
  const bars: Snapshot["bars"] = {};
  for (const p of pairs) {
    const cs = fillGaps(clean(candles[p.mint] ?? []).filter((c) => c.t <= end), BAR, end).slice(-keep);
    if (cs.length > 1) bars[p.mint] = pack(cs);
  }
  return { t, pairs, bars, depth, trades: Object.fromEntries(Object.entries(trades).map(([k, v]) => [k, v.map((x) => [x.t, x.side === "buy" ? 1 : 0, Number(x.usd.toPrecision(4)), Number(x.price.toPrecision(6))])])) };
}
