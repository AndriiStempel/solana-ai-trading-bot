import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ruleProposals, shortlist, type Candidate } from "../terminal/analyst";
import * as engine from "../terminal/engine";
import { impact } from "../terminal/fills";
import { fillGaps } from "../terminal/indicators";
import { analyse, BAR, WARMUP, type Features } from "../terminal/signals";
import type { Candle, Depth, Pair, Trade } from "../terminal/types";
import { SOL_MINT, type Phase, type Row } from "../terminal/world";
import { claudeProposals, claudeReady } from "./claude";
import { fetchBusiestPool, fetchCandles, fetchTopPools, fetchTrades, geckoBacklog, type Interval } from "./gecko";
import { fetchDepth, fetchPairs, fetchPrices } from "./jupiter";

const DIR = process.env.DATA_DIR ?? "data/live";
const TTL: Record<Interval, number> = { "1m": 30_000, "5m": 60_000, "15m": 120_000, "1h": 300_000, "4h": 600_000, "1d": 1_800_000 };

type Track = { bars: Candle[]; feats: (Features | null)[]; form: Candle | null };
type Cached<T> = { at: number; value: T };

const load = <T>(name: string): T | null => {
  try {
    const file = join(DIR, `${name}.json`);
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : null;
  } catch {
    return null;
  }
};
/** Writes to a temporary file first, so a crash cannot leave half a state behind. */
const save = (name: string, value: unknown) => {
  mkdirSync(DIR, { recursive: true });
  const file = join(DIR, `${name}.json`);
  writeFileSync(`${file}.tmp`, JSON.stringify(value));
  renameSync(`${file}.tmp`, file);
};

/** Real market and paper account, running on the server whether or not a page is open. */
class Live {
  pairs: Pair[] = [];
  state: engine.State = engine.restore(load("state")) ?? engine.emptyState();
  thinking = false;
  problem: string | null = null;
  private pools: Record<string, string> = load("pools") ?? {};
  private tracks = new Map<string, Track>();
  private price = new Map<string, { v: number; at: number }>();
  private depth = new Map<string, Depth>();
  private candleCache = new Map<string, Cached<Candle[]>>();
  private tradeCache = new Map<string, Cached<Trade[]>>();
  private busy = new Set<string>();
  private queue: string[] = [];
  private open = SOL_MINT;
  private openAt = 0;

  constructor() {
    for (const [mint, bars] of Object.entries(load<Record<string, Candle[]>>("bars") ?? {})) this.setBars(mint, bars);
    this.every(15 * 60_000, "pairs", () => this.refreshPairs());
    this.every(30_000, "prices", () => this.refreshPrices(this.pairs.map((p) => p.mint)));
    this.every(10_000, "open", async () => {
      if (Date.now() - this.openAt < 60_000) await this.refreshPrices([this.open]);
    });
    this.every(1_000, "history", () => this.backfill());
    /* Stops have their own timer, so a slow model or data source cannot hold them up. */
    this.every(2_000, "stops", async () => this.commit(engine.manage(this.state, this.market())));
    this.every(2_000, "cycle", () => this.cycle());
    this.every(120_000, "save", async () => save("bars", Object.fromEntries([...this.tracks].map(([k, v]) => [k, v.bars.slice(-300)]))));
  }

  private every(ms: number, name: string, job: () => Promise<void>) {
    const run = async () => {
      if (this.busy.has(name)) return;
      this.busy.add(name);
      try {
        await job();
        if (this.problem?.startsWith(`${name}:`)) this.problem = null;
      } catch (e) {
        this.problem = `${name}: ${e instanceof Error ? e.message : e}`;
      } finally {
        this.busy.delete(name);
      }
    };
    void run();
    setInterval(run, ms).unref();
  }

  private async refreshPairs() {
    this.pairs = await fetchPairs();
    const now = Date.now();
    for (const p of this.pairs) this.tick(p.mint, p.price, now);
    const missing = this.pairs.filter((p) => !this.pools[p.mint]).map((p) => p.mint);
    if (missing.length) {
      Object.assign(this.pools, await fetchTopPools(missing));
      save("pools", this.pools);
    }
    this.queue = [...this.pairs].sort((a, b) => Number(!!a.block) - Number(!!b.block)).map((p) => p.mint).filter((m) => this.needsHistory(m));
  }

  private async refreshPrices(mints: string[]) {
    if (!mints.length) return;
    const got = await fetchPrices(mints);
    const now = Date.now();
    for (const [mint, v] of Object.entries(got)) this.tick(mint, v, now);
  }

  private setBars(mint: string, raw: Candle[]) {
    const bars = fillGaps(raw, BAR).slice(-700);
    const form = this.tracks.get(mint)?.form ?? null;
    this.tracks.set(mint, { bars, feats: analyse(bars), form: form && form.t > (bars.at(-1)?.t ?? 0) ? form : null });
  }

  /** Folds a price into the forming bar and closes the bar when its quarter hour ends. */
  private tick(mint: string, v: number, now: number) {
    this.price.set(mint, { v, at: now });
    const tr = this.tracks.get(mint);
    if (!tr) return;
    const t = Math.floor(now / BAR) * BAR;
    if (tr.form && tr.form.t < t) {
      const usual = tr.bars.slice(-96).reduce((a, b) => a + b.v, 0) / Math.min(96, tr.bars.length);
      tr.bars.push({ ...tr.form, v: tr.form.v || usual });
      tr.bars.splice(0, tr.bars.length - 700);
      tr.feats = analyse(tr.bars);
      tr.form = null;
    }
    const f = tr.form;
    tr.form = f ? { ...f, h: Math.max(f.h, v), l: Math.min(f.l, v), c: v } : { t, o: v, h: v, l: v, c: v, v: 0 };
  }

  private needsHistory(mint: string) {
    const last = this.tracks.get(mint)?.bars.at(-1);
    return !last || this.tracks.get(mint)!.bars.length <= WARMUP || Date.now() - last.t > 3 * BAR;
  }

  /** One pair at a time, tradable pairs first, and only while nobody waits for a chart. */
  private async backfill() {
    if (geckoBacklog() > 0) return;
    const mint = this.queue.shift() ?? this.oldest();
    if (!mint) return;
    this.fetched.set(mint, Date.now());
    const pair = this.pairs.find((p) => p.mint === mint);
    if (pair && !pair.block && !this.busiest.has(mint)) {
      this.pools[mint] = (await fetchBusiestPool(mint)) ?? this.pools[mint];
      this.busiest.add(mint);
    }
    if (!this.pools[mint]) return;
    const now = Math.floor(Date.now() / BAR) * BAR;
    const cs = await fetchCandles(this.pools[mint], mint, "15m", 500);
    if (cs.length) this.setBars(mint, fillGaps(cs.filter((c) => c.t < now), BAR, now - BAR));
  }
  private busiest = new Set<string>();
  private fetched = new Map<string, number>();
  /** Bars closed here carry an estimated volume, so tradable pairs get real candles again every hour. */
  private oldest() {
    const due = this.pairs.filter((p) => !p.block && Date.now() - (this.fetched.get(p.mint) ?? 0) > 3_600_000);
    return due.sort((a, b) => (this.fetched.get(a.mint) ?? 0) - (this.fetched.get(b.mint) ?? 0))[0]?.mint;
  }

  private feature = (mint: string): Features | null => {
    const tr = this.tracks.get(mint);
    if (!tr || this.needsHistory(mint)) return null;
    return tr.feats[tr.feats.length - 1];
  };

  market(): engine.Market {
    const by = new Map(this.pairs.map((p) => [p.mint, p]));
    return {
      now: Date.now(),
      solPrice: this.price.get(SOL_MINT)?.v ?? 0,
      regime: this.feature(SOL_MINT)?.regime ?? null,
      quote: (mint) => {
        const p = by.get(mint);
        const px = this.price.get(mint);
        if (!p || !px) return null;
        return { sym: p.sym, price: px.v, at: px.at, liq: p.liq, block: p.block, kind: p.kind, features: this.feature(mint), impact: (side, usd) => impact(this.depth.get(mint), side, usd, p.liq) };
      },
    };
  }

  private candidates(): Candidate[] {
    return shortlist(
      this.pairs.flatMap((pair) => {
        const f = this.feature(pair.mint);
        const px = this.price.get(pair.mint);
        return f && px ? [{ pair: { ...pair, price: px.v }, f, held: this.state.positions.some((p) => p.mint === pair.mint), spreadPct: impact(this.depth.get(pair.mint), "buy", 1_000, pair.liq) * 100 }] : [];
      }),
      this.state.limits.sideways,
    );
  }

  private commit(next: engine.State) {
    if (next === this.state) return;
    this.state = next;
    save("state", next);
  }

  private async cycle() {
    if (!this.pairs.length) return;
    const now = Date.now();
    const cycle = Math.floor(now / BAR);
    /* Half a minute after the bar closes, so that every pair has a price from the new bar. */
    if (!this.state.running || cycle <= this.state.lastCycle || now % BAR < 35_000) return;
    this.thinking = true;
    try {
      const list = this.candidates();
      for (const c of list) await this.depthOf(c.pair.mint, 10 * 60_000);
      const equity = engine.equity(this.state, this.market());
      const { maxTradeUsd, sideways } = this.state.limits;
      let by: engine.Author = "rules";
      let proposals = ruleProposals(list, equity, this.state.limits);
      if (claudeReady() && list.length) {
        by = "claude";
        try {
          proposals = await claudeProposals(list, { equity, cash: this.state.vault?.USDC ?? 0, maxTradeUsd, marketRegime: this.feature(SOL_MINT)?.regime ?? "unknown", sideways });
        } catch (e) {
          proposals = [];
          this.problem = `claude: ${e instanceof Error ? e.message : e}`;
        }
      }
      this.commit(engine.runCycle(this.state, cycle, by, proposals, this.market()));
    } finally {
      this.thinking = false;
    }
  }

  phase(): Phase {
    if (!this.state.vault || !this.state.running) return "off";
    if (this.thinking) return "think";
    if (Date.now() < this.state.pausedUntil) return "wait";
    return this.state.positions.length ? "hold" : "scan";
  }

  view() {
    const rows: Row[] = this.pairs.map((p) => {
      const px = this.price.get(p.mint);
      const tr = this.tracks.get(p.mint);
      const f = this.feature(p.mint);
      const bars = f ? tr!.bars : [];
      const price = px?.v ?? p.price;
      const day = bars[bars.length - 96]?.o;
      return { ...p, price, ch24h: day ? price / day - 1 : p.ch24h, score: f?.score ?? null, f, spark: bars.length ? [...bars.slice(-96).filter((_, i) => i % 4 === 0).map((b) => b.c), price] : [], at: px?.at ?? 0 };
    });
    return {
      mode: "live" as const, now: Date.now(), rows, state: { ...this.state, equity: this.state.equity.slice(-600), decisions: this.state.decisions.slice(0, 60), closed: this.state.closed.slice(0, 200) }, phase: this.phase(),
      analyst: (claudeReady() ? "claude" : "rules") as engine.Author, problem: this.problem, pending: this.queue.length,
    };
  }

  focus(mint: string) {
    if (!this.pairs.some((p) => p.mint === mint)) return false;
    this.open = mint;
    this.openAt = Date.now();
    return true;
  }

  async candles(mint: string, tf: Interval): Promise<Candle[]> {
    const id = `${mint}:${tf}`;
    const hit = this.candleCache.get(id);
    if (hit && Date.now() - hit.at < TTL[tf]) return hit.value;
    if (hit && geckoBacklog() > 0) return hit.value;
    if (!this.pools[mint]) return [];
    const value = await fetchCandles(this.pools[mint], mint, tf, 500);
    this.candleCache.set(id, { at: Date.now(), value });
    if (this.candleCache.size > 300) this.candleCache.delete(this.candleCache.keys().next().value!);
    return value;
  }

  async depthOf(mint: string, maxAge = 60_000): Promise<Depth | null> {
    const hit = this.depth.get(mint);
    if (hit && Date.now() - hit.t < maxAge) return hit;
    const pair = this.pairs.find((p) => p.mint === mint);
    if (!pair) return null;
    const d = await fetchDepth({ ...pair, price: this.price.get(mint)?.v ?? pair.price });
    this.depth.set(mint, d);
    return d;
  }

  async trades(mint: string): Promise<Trade[]> {
    const hit = this.tradeCache.get(mint);
    if (hit && (Date.now() - hit.at < 45_000 || geckoBacklog() > 0)) return hit.value;
    if (!this.pools[mint]) return [];
    const value = (await fetchTrades(this.pools[mint], mint)).slice(0, 60);
    this.tradeCache.set(mint, { at: Date.now(), value });
    return value;
  }

  act(change: (s: engine.State, m: engine.Market) => engine.State) {
    this.commit(change(this.state, this.market()));
  }
}

const shared = globalThis as { __live?: Live };
/** One feed per server process. A hosted copy (Vercel) has no lasting process, so it only plays the recording. */
export const live = () => {
  if (process.env.VERCEL) throw new Error("live mode is off on this host");
  return (shared.__live ??= new Live());
};
