import { shortlist, type Candidate } from "../terminal/analyst";
import type * as engine from "../terminal/engine";
import { impact } from "../terminal/fills";
import { fillGaps } from "../terminal/indicators";
import { analyse, BAR, WARMUP, type Features } from "../terminal/signals";
import type { Candle, Depth, Pair } from "../terminal/types";
import { SOL_MINT, type Row } from "../terminal/world";
import { fetchBusiestPool, fetchCandles, fetchTopPools, geckoBacklog } from "./gecko";
import { fetchDepth, fetchPrices, fetchTokens, toPair } from "./jupiter";

type Track = { bars: Candle[]; feats: (Features | null)[]; form: Candle | null };

/** The market as it is now: pairs, prices, candles and depth. Runs on the server and in the browser alike. */
export class Feed {
  pairs: Pair[] = [];
  readonly tracks = new Map<string, Track>();
  readonly price = new Map<string, { v: number; at: number }>();
  /** Pairs whose candles are still to come, the most wanted first. */
  queue: string[] = [];
  private depths = new Map<string, Depth>();
  private fetched = new Map<string, number>();
  private busiest = new Set<string>();

  /** `limit` is the number of candles kept for each pair. */
  constructor(public pools: Record<string, string> = {}, private limit = 700) {}

  /** Takes a new pair list. A pair with an open position stays even after it leaves the list, or its stop would go blind. `priced` says that the prices in the list are current. */
  setPairs(list: Pair[], held: string[] = [], priced = true) {
    const now = Date.now();
    this.pairs = [...list, ...this.pairs.filter((p) => held.includes(p.mint) && !list.some((x) => x.mint === p.mint))];
    if (priced) for (const p of list) if (p.price) this.tick(p.mint, p.price, now);
    const tradable = this.pairs.filter((p) => !p.block);
    /* Trades need a rising pair, so those are worth knowing first. SOL sets the mood for all others. */
    const wanted = (p: Pair) => (p.mint === SOL_MINT ? 1e9 : held.includes(p.mint) ? 1e8 : p.ch24h + 2 * p.ch1h);
    this.queue = [...tradable.sort((a, b) => wanted(b) - wanted(a)), ...this.pairs.filter((p) => p.block)].map((p) => p.mint).filter((m) => this.needsHistory(m));
  }
  /** The same, but a pair with an open position that is no longer in the list is asked for by itself, so its price and liquidity stay current. */
  async renew(list: Pair[], held: string[], priced = true) {
    const gone = held.filter((m) => !list.some((p) => p.mint === m));
    const own = gone.length ? (await fetchTokens(gone)).filter((t) => gone.includes(t.id)).map(toPair) : [];
    this.setPairs([...list, ...own], held, priced);
  }
  /** Tradable pairs still without candles. */
  get pending() {
    return this.pairs.filter((p) => !p.block && this.needsHistory(p.mint)).length;
  }

  async findPools(): Promise<boolean> {
    const missing = this.pairs.filter((p) => !this.pools[p.mint]).map((p) => p.mint);
    if (missing.length) Object.assign(this.pools, await fetchTopPools(missing));
    return missing.length > 0;
  }

  async refreshPrices(mints: string[]) {
    /* Each part counts as soon as it comes, so a late one does not hold up the rest. */
    for (let i = 0; i < mints.length; i += 50) {
      const got = await fetchPrices(mints.slice(i, i + 50));
      const now = Date.now();
      for (const [mint, v] of Object.entries(got)) this.tick(mint, v, now);
    }
  }

  setBars(mint: string, raw: Candle[]) {
    const bars = fillGaps(raw, BAR).slice(-this.limit);
    const form = this.tracks.get(mint)?.form ?? null;
    this.tracks.set(mint, { bars, feats: analyse(bars), form: form && form.t > (bars.at(-1)?.t ?? 0) ? form : null });
  }

  /** Folds a price into the forming bar and closes the bar when its quarter hour ends. */
  tick(mint: string, v: number, now: number) {
    this.price.set(mint, { v, at: now });
    const tr = this.tracks.get(mint);
    if (!tr) return;
    const t = Math.floor(now / BAR) * BAR;
    if (tr.form && tr.form.t < t) {
      const usual = tr.bars.slice(-96).reduce((a, b) => a + b.v, 0) / Math.min(96, tr.bars.length);
      /* Quarter hours without any price, as when a laptop sleeps, are filled with flat candles. */
      tr.bars = fillGaps([...tr.bars, { ...tr.form, v: tr.form.v || usual }], BAR, t - BAR).slice(-this.limit);
      tr.feats = analyse(tr.bars);
      tr.form = null;
    }
    const f = tr.form;
    tr.form = f ? { ...f, h: Math.max(f.h, v), l: Math.min(f.l, v), c: v } : { t, o: v, h: v, l: v, c: v, v: 0 };
  }

  needsHistory(mint: string) {
    const tr = this.tracks.get(mint);
    const last = tr?.bars.at(-1);
    return !last || tr!.bars.length <= WARMUP || Date.now() - last.t > 3 * BAR;
  }

  /** Puts a pair at the head of the queue. */
  want(mint: string) {
    if (this.queue[0] !== mint) this.queue = [mint, ...this.queue.filter((m) => m !== mint)];
  }

  /** Loads the candles of one pair, unless calls are already waiting. Returns the pair that got them. */
  async backfill(): Promise<string | null> {
    if (geckoBacklog() > 0) return null;
    const mint = this.queue.shift() ?? this.oldest();
    if (!mint) return null;
    this.fetched.set(mint, Date.now());
    const pair = this.pairs.find((p) => p.mint === mint);
    try {
      if (pair && !pair.block && !this.busiest.has(mint) && !this.known.has(this.pools[mint])) {
        this.pools[mint] = (await fetchBusiestPool(mint)) ?? this.pools[mint];
        this.busiest.add(mint);
      }
      if (!this.pools[mint]) return null;
      return this.accept(mint, await fetchCandles(this.pools[mint], mint, "15m", this.limit, undefined, 1)) ? mint : null;
    } catch (e) {
      /* The others go on without a failing pair. Nothing can be judged without SOL, so it stays first. */
      if (this.needsHistory(mint)) this.queue = mint === SOL_MINT ? [mint, ...this.queue] : [...this.queue, mint];
      throw e;
    }
  }
  /** Takes loaded candles, leaving out the one still forming. */
  accept(mint: string, cs: Candle[]): boolean {
    const now = Math.floor(Date.now() / BAR) * BAR;
    const done = cs.filter((c) => c.t < now);
    if (!done.length) return false;
    this.fetched.set(mint, Date.now());
    this.setBars(mint, fillGaps(done, BAR, now - BAR));
    return true;
  }
  /** Pools already known to be the busiest of their token. */
  known = new Set<string>();
  /** Bars closed here carry an estimated volume, so tradable pairs get real candles again every hour. */
  private oldest() {
    const due = this.pairs.filter((p) => !p.block && Date.now() - (this.fetched.get(p.mint) ?? 0) > 3_600_000);
    return due.sort((a, b) => (this.fetched.get(a.mint) ?? 0) - (this.fetched.get(b.mint) ?? 0))[0]?.mint;
  }

  feature = (mint: string): Features | null => {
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
        return { sym: p.sym, price: px.v, at: px.at, liq: p.liq, block: p.block, kind: p.kind, features: this.feature(mint), impact: (side, usd) => impact(this.depths.get(mint), side, usd, p.liq) };
      },
    };
  }

  candidates(s: engine.State): Candidate[] {
    return shortlist(
      this.pairs.flatMap((pair) => {
        const f = this.feature(pair.mint);
        const px = this.price.get(pair.mint);
        return f && px ? [{ pair: { ...pair, price: px.v }, f, held: s.positions.some((p) => p.mint === pair.mint), spreadPct: impact(this.depths.get(pair.mint), "buy", 1_000, pair.liq) * 100 }] : [];
      }),
      s.limits,
    );
  }

  rows(): Row[] {
    return this.pairs.map((p) => {
      const px = this.price.get(p.mint);
      const f = this.feature(p.mint);
      const bars = f ? this.tracks.get(p.mint)!.bars : [];
      const price = px?.v ?? p.price;
      const day = bars[bars.length - 96]?.o;
      return { ...p, price, ch24h: day ? price / day - 1 : p.ch24h, score: f?.score ?? null, f, spark: bars.length ? [...bars.slice(-96).filter((_, i) => i % 4 === 0).map((b) => b.c), price] : [], at: px?.at ?? 0 };
    });
  }

  knownDepth = (mint: string) => this.depths.get(mint) ?? null;
  async depthOf(mint: string, maxAge = 60_000): Promise<Depth | null> {
    const hit = this.depths.get(mint);
    if (hit && Date.now() - hit.t < maxAge) return hit;
    const pair = this.pairs.find((p) => p.mint === mint);
    if (!pair) return null;
    const d = await fetchDepth({ ...pair, price: this.price.get(mint)?.v ?? pair.price });
    this.depths.set(mint, d);
    return d;
  }
}
