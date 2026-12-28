import type { Market, State } from "./engine";
import * as engine from "./engine";
import { ruleProposals, shortlist, type Candidate } from "./analyst";
import { impact } from "./fills";
import { tradeCosts } from "./review";
import { RULES, type Rules } from "./rules";
import { analyse, BAR, WARMUP, type Features } from "./signals";
import { unpack, type Snapshot } from "./snapshot";
import type { Candle, Depth, Pair } from "./types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export type Row = Pair & { score: number | null; f: Features | null; spark: number[]; at: number };
export type Phase = "off" | "wait" | "scan" | "think" | "hold";

type Track = { pair: Pair; bars: Candle[]; feats: (Features | null)[] };

/** Recorded market. Price inside a bar runs open, first extreme, second extreme, close. */
export class Recording {
  readonly tracks = new Map<string, Track>();
  readonly depth: Record<string, Depth>;
  readonly start: number;
  readonly end: number;

  constructor(readonly snap: Snapshot) {
    this.depth = snap.depth;
    for (const pair of snap.pairs) {
      if (!snap.bars[pair.mint]) continue;
      const bars = unpack(snap.bars[pair.mint]);
      this.tracks.set(pair.mint, { pair, bars, feats: analyse(bars) });
    }
    const sol = this.tracks.get(SOL_MINT)?.bars ?? [...this.tracks.values()][0].bars;
    this.end = sol[sol.length - 1].t + BAR;
    this.start = sol[0].t + WARMUP * BAR;
  }

  index = (tr: Track, now: number) => Math.min(tr.bars.length - 1, Math.floor((now - tr.bars[0].t) / BAR));

  price(tr: Track, now: number): number | null {
    const i = this.index(tr, now);
    if (i < 0) return null;
    const b = tr.bars[i];
    const x = Math.min(1, (now - b.t) / BAR) * 3;
    const path = b.c >= b.o ? [b.o, b.l, b.h, b.c] : [b.o, b.h, b.l, b.c];
    const k = Math.min(2, Math.floor(x));
    return path[k] + (path[k + 1] - path[k]) * (x - k);
  }

  /** The candle still being drawn, using only the part of its path already travelled. */
  forming(tr: Track, now: number): Candle | null {
    const i = this.index(tr, now);
    if (i < 0) return null;
    const b = tr.bars[i];
    const p = this.price(tr, now)!;
    const x = ((now - b.t) / BAR) * 3;
    const up = b.c >= b.o;
    const seen = [b.o, p, ...(x >= 1 ? [up ? b.l : b.h] : []), ...(x >= 2 ? [up ? b.h : b.l] : [])];
    return { t: b.t, o: b.o, h: Math.max(...seen), l: Math.min(...seen), c: p, v: Math.round(b.v * Math.min(1, x / 3)) };
  }

  feature(tr: Track, now: number): Features | null {
    const i = this.index(tr, now) - 1;
    return i >= 0 ? tr.feats[i] : null;
  }

  market(now: number): Market {
    const sol = this.tracks.get(SOL_MINT);
    return {
      now,
      solPrice: this.quotePrice(SOL_MINT, now) ?? 0,
      regime: sol ? (this.feature(sol, now)?.regime ?? null) : null,
      quote: (mint) => {
        const tr = this.tracks.get(mint);
        const price = tr && this.price(tr, now);
        if (!tr || price === null || price === undefined) return null;
        return { sym: tr.pair.sym, price, at: now, liq: tr.pair.liq, block: tr.pair.block, kind: tr.pair.kind, features: this.feature(tr, now), impact: (side, usd) => impact(this.depth[mint], side, usd, tr.pair.liq) };
      },
    };
  }

  quotePrice(mint: string, now: number) {
    const tr = this.tracks.get(mint);
    return tr ? this.price(tr, now) : null;
  }

  rows(now: number): Row[] {
    return this.snap.pairs.map((pair) => {
      const tr = this.tracks.get(pair.mint);
      const price = tr && this.price(tr, now);
      if (!tr || !price) return { ...pair, score: null, f: null, spark: [], at: this.snap.t };
      const i = this.index(tr, now);
      const f = this.feature(tr, now);
      const day = tr.bars[Math.max(0, i - 96)].o;
      const spark: number[] = [];
      for (let k = Math.max(0, i - 96); k < i; k += 4) spark.push(tr.bars[k].c);
      return { ...pair, price, ch24h: price / day - 1, ch1h: price / tr.bars[Math.max(0, i - 4)].o - 1, score: f?.score ?? null, f, spark: [...spark, price], at: now };
    });
  }

  candidates(s: State, now: number, rules: Rules = RULES): Candidate[] {
    const all: Candidate[] = [];
    for (const tr of this.tracks.values()) {
      const f = this.feature(tr, now);
      const price = this.price(tr, now);
      if (f && price) all.push({ pair: { ...tr.pair, price }, f, held: s.positions.some((p) => p.mint === tr.pair.mint), spreadPct: impact(this.depth[tr.pair.mint], "buy", 1_000, tr.pair.liq) * 100 });
    }
    return shortlist(all, s.limits.sideways, rules);
  }

  /** Moves the paper account from one moment to the next, stopping at every point where a price path turns. */
  advance(s0: State, from: number, to: number, each?: (s: State, now: number) => void, rules: Rules = RULES): State {
    let s = s0;
    const step = BAR / 3;
    for (let t = Math.floor(from / step) * step + step; t <= to; t += step) {
      const m = this.market(t);
      if (s.positions.length || s.closed.length) s = engine.manage(s, m);
      if (t % BAR === 0) {
        s = engine.runCycle(s, t / BAR, "rules", s.running ? ruleProposals(this.candidates(s, t, rules), engine.equity(s, m), s.limits, rules) : [], m, rules);
        if (s.vault && (t / BAR) % 4 === 0) s = engine.mark(s, m);
        each?.(s, t);
      }
    }
    return s;
  }
}

export type Backtest = { from: number; to: number; start: number; end: number; ret: number; hold: number; drawdown: number; trades: number; wins: number; costs: number; closed: engine.Closed[]; curve: { t: number; bot: number; hold: number }[] };

/** The same engine and rules over the whole recording, against buying SOL at the start and waiting. */
export function backtest(rec: Recording, limits: engine.Limits, rules: Rules = RULES, cash = 10_000): Backtest {
  let s = engine.deposit({ ...engine.emptyState(), wallet: { USDC: cash, SOL: 0, tokens: {} }, limits }, "USDC", cash, rec.market(rec.start));
  s = { ...s, running: true };
  const sol0 = rec.quotePrice(SOL_MINT, rec.start)!;
  const curve: Backtest["curve"] = [];
  let peak = cash;
  let drawdown = 0;
  s = rec.advance(s, rec.start, rec.end, (x, now) => {
    const v = engine.equity(x, rec.market(now));
    peak = Math.max(peak, v);
    drawdown = Math.max(drawdown, 1 - v / peak);
    if ((now / BAR) % 4 === 0) curve.push({ t: now, bot: v, hold: (cash * rec.quotePrice(SOL_MINT, now)!) / sol0 });
  }, rules);
  s = engine.closeAll(s, rec.market(rec.end), "manual");
  const end = s.vault!.USDC;
  curve.push({ t: rec.end, bot: end, hold: (cash * rec.quotePrice(SOL_MINT, rec.end)!) / sol0 });
  return { from: rec.start, to: rec.end, start: cash, end, ret: end / cash - 1, hold: rec.quotePrice(SOL_MINT, rec.end)! / sol0 - 1, drawdown, trades: s.closed.length, wins: s.closed.filter((c) => c.pnl > 0).length, costs: s.closed.reduce((a, c) => a + tradeCosts(c), 0), closed: s.closed, curve };
}
