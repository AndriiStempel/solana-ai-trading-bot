import { Feed } from "../market/feed";
import { fetchTrades } from "../market/gecko";
import { Lab } from "../market/lab";
import POOLS from "../market/pools.json";
import { apply, type Action } from "../terminal/actions";
import { ruleProposals } from "../terminal/analyst";
import * as engine from "../terminal/engine";
import { aggregate, fillGaps } from "../terminal/indicators";
import { SCAN_STEPS, scanSize, signalStep, watchlist, type ScanLine, type SignalStep } from "../terminal/scan";
import { BAR } from "../terminal/signals";
import { build, pack, unpack } from "../terminal/snapshot";
import type { Candle, Pair, Trade } from "../terminal/types";
import { Recording, SOL_MINT, type Phase } from "../terminal/world";
import { TF_MS, type Backend, type Tf, type View } from "./backend";
import { newVisit } from "./visit";

/* The first version of the account traded another style by default. Its data stays in the browser under "tradbot-now-v1". */
const KEY = "tradbot-now-v2";
const BARS = "tradbot-now-bars-v1";
/** Limits of the starting balance, in dollars. */
export const START_RANGE = [100, 100_000] as const;
/** After a longer silence the prices in between are read from candles first. */
const AWAY_MS = 180_000;

/** Lines of the scanner kept for the screen. */
const LINES = 80;

const dayLimit = (usd: number) => Math.max(10, Math.round(usd / 10));

type NewLine = ScanLine extends infer L ? (L extends ScanLine ? Omit<L, "id" | "t"> : never) : never;
type Saved = { state: engine.State; /** Last moment the stops were watched. */ seen: number };

/**
 * The bot of one visitor, running in their browser on current prices. It starts when they choose
 * a sum and works while the page is open. Nothing here reads the recording.
 */
export class BrowserBackend implements Backend {
  readonly tfs: Tf[] = ["15m", "1h", "4h", "1d"];
  /** The bot had been working before this visit and goes on by itself. */
  readonly resumes: boolean;
  /** The separate account for new coins. */
  readonly lab = new Lab(() => this.changed());
  private readonly born = Date.now();
  private feed = new Feed({ ...POOLS }, 1_000);
  private state: engine.State;
  private seen: number;
  /** Set while the time the page was closed is still to be checked against candles. */
  private missed: number | null = null;
  /** The quarter hour in which the candles of a pair were last loaded. */
  private loaded = new Map<string, number>();
  private upToDate = (mint: string) => this.loaded.get(mint) === Math.floor(Date.now() / BAR);
  private current: View | null = null;
  private listeners = new Set<() => void>();
  private timers: ReturnType<typeof setInterval>[] = [];
  private busy = new Set<string>();
  private problems = new Map<string, string>();
  /** When the pair list came. */
  private listed = 0;
  private open: string | null = null;
  private openAt = 0;
  private thinking = false;
  private gone = false;
  private release = () => {};
  private tape = new Map<string, { at: number; busy: boolean; value: Trade[] | null }>();

  constructor() {
    const old = this.load();
    this.state = old?.state ?? { ...engine.emptyState(), limits: engine.SCAN_LIMITS };
    this.seen = old?.seen ?? Date.now();
    this.resumes = newVisit() && !!this.state.vault && this.state.running;
    this.feed.known = new Set(Object.values(POOLS));
    try {
      for (const [mint, p] of Object.entries(JSON.parse(localStorage.getItem(BARS) ?? "{}") as Record<string, ReturnType<typeof pack>>)) this.feed.setBars(mint, unpack(p));
    } catch {
      /* Damaged or missing candles are loaded again. */
    }
    /* One account cannot trade in two tabs at once: the newest tab takes over. */
    void navigator.locks?.request(KEY, { steal: true }, () => new Promise<void>((done) => (this.release = done))).catch(() => this.leave("elsewhere"));
    addEventListener("pagehide", this.saveAll);

    this.every(20_000, "pairs", async () => {
      if (Date.now() - this.listed > 15 * 60_000) await this.refreshPairs();
    });
    this.every(1_000, "history", () => this.history());
    this.every(1_000, "shared", () => this.shared());
    this.every(1_000, "stops", async () => this.watch());
    this.every(2_000, "cycle", () => this.cycle());
    /* Jupiter allows about 30 calls a minute. The scanner's coins have their own faster call below, so the full list can come half as often. */
    let round = 0;
    this.every(30_000, "prices", async () => {
      if (round++ % 2 && this.state.limits.style === "scan") return;
      await this.prices(this.feed.pairs.map((p) => p.mint));
    });
    /* One call covers all of these, so the coins in work get a new price every five seconds. */
    this.every(5_000, "open", () => this.prices([...this.held(), ...this.watched().map((p) => p.mint), ...(this.open && Date.now() - this.openAt < 60_000 ? [this.open] : [])]));
    this.every(15_000, "scan", () => this.lab.scan());
    this.every(20_000, "lab", () => this.lab.watch());
    this.every(700, "scanner", () => this.step());
    this.every(60_000, "mark", async () => {
      if (this.state.vault && this.priced() && this.missed === null && this.held().every((m) => this.feed.price.has(m))) this.commit(engine.mark(this.state, this.feed.market()));
    });
    this.every(60_000, "save", async () => this.saveAll());
    this.every(2_000, "view", async () => this.changed());
  }

  private every(ms: number, name: string, job: () => Promise<void>) {
    const run = async () => {
      if (this.busy.has(name) || this.gone) return;
      this.busy.add(name);
      try {
        await job();
        this.problems.delete(name);
      } catch (e) {
        this.problems.set(name, `${name}: ${e instanceof Error ? e.message : e}`);
      } finally {
        this.busy.delete(name);
      }
    };
    void run();
    this.timers.push(setInterval(run, ms));
  }

  private load(): Saved | null {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
      if (!v) return null;
      const state = engine.restore(v.state);
      return state && Number.isFinite(v.seen) ? { state, seen: Math.min(v.seen, Date.now()) } : null;
    } catch {
      return null;
    }
  }
  private save() {
    if (this.gone) return;
    try {
      const { state } = this;
      localStorage.setItem(KEY, JSON.stringify({ state: { ...state, equity: engine.thin(state.equity, Date.now()), decisions: state.decisions.slice(0, 120), closed: state.closed.slice(0, 500) }, seen: this.missed ?? this.seen } satisfies Saved));
    } catch {
      /* Private mode or a full quota: the bot works, it only forgets on reload. */
    }
  }
  private saveAll = () => {
    this.save();
    if (this.gone) return;
    try {
      const ready = this.feed.pairs.filter((p) => !p.block && !this.feed.needsHistory(p.mint));
      if (ready.length) localStorage.setItem(BARS, JSON.stringify(Object.fromEntries(ready.map((p) => [p.mint, pack(this.feed.tracks.get(p.mint)!.bars.slice(-420))]))));
    } catch {
      /* Without room for candles they are loaded again next time. */
    }
  };
  private commit(next: engine.State) {
    if (next === this.state) return;
    const known = new Set(this.state.closed.slice(0, 60).map((c) => c.id));
    if (this.state.vault) for (const c of next.closed.slice(0, 60).reverse()) if (!known.has(c.id) && !this.state.closed.includes(c)) this.note({ mint: c.mint, sym: c.sym, step: "closed", ok: c.pnl > 0, value: c.pnl, reason: c.reason });
    this.state = next;
    this.save();
    this.changed();
  }

  private held = () => this.state.positions.map((p) => p.mint);
  /** Prices are fresh enough to trade on. */
  priced = () => Date.now() - (this.feed.price.get(SOL_MINT)?.at ?? 0) < engine.STALE_MS;

  private async refreshPairs() {
    const res = await fetch("/api/pairs");
    if (!res.ok) throw new Error(`pairs answered ${res.status}`);
    await this.feed.renew((await res.json()) as Pair[], this.held(), false);
    this.listed = Date.now();
    this.changed();
    await this.prices(this.feed.pairs.map((p) => p.mint));
    await this.feed.findPools();
    /* Candles of the scanner's coins come first, SOL at the very head. */
    for (const p of [...this.watched()].reverse()) if (this.feed.needsHistory(p.mint)) this.feed.want(p.mint);
  }
  private async prices(mints: string[]) {
    const before = this.feed.price.size;
    try {
      await this.feed.refreshPrices([...new Set(mints)]);
    } finally {
      /* The bot may have started before these pairs had a price, so they get their turn now. */
      if (this.feed.price.size > before) this.look();
    }
  }

  /** After a break, open trades wait for the candles of the gap, so these come first. */
  private urgent() {
    const late = !!this.tail && Date.now() >= this.tail.bar + BAR + 35_000;
    const next = this.missed === null && !late ? undefined : [...this.held(), SOL_MINT].find((m) => !this.upToDate(m));
    if (next) this.feed.want(next);
  }
  private async history() {
    if (!this.feed.pairs.length) return;
    /* Our own server is asked first. While it is busy, this browser asks the source itself. */
    this.urgent();
    if (this.feed.queue.length && Date.now() >= this.sharedAt) return;
    const first = this.feed.queue[0];
    const isNew = !!first && this.feed.needsHistory(first);
    const mint = await this.feed.backfill();
    if (!mint) return;
    this.arrived(mint, isNew && mint === first);
  }
  /** The same candles from our own server, which keeps what other visitors have already loaded. */
  private async shared() {
    this.urgent();
    while (!this.gone && this.feed.queue.length && Date.now() > this.sharedAt) {
      const mint = this.feed.queue.shift()!;
      const isNew = this.feed.needsHistory(mint);
      const res = await fetch(`/api/history?mint=${mint}`).catch(() => null);
      if (res?.status === 200 && this.feed.accept(mint, (await res.json()) as Candle[])) this.arrived(mint, isNew);
      else {
        if (this.feed.needsHistory(mint) || !isNew) this.feed.want(mint);
        this.sharedAt = Date.now() + 13_000;
      }
    }
  }
  private sharedAt = 0;
  private arrived(mint: string, isNew: boolean) {
    this.loaded.set(mint, Math.floor(Date.now() / BAR));
    /* Nothing is judged before SOL is known, so its arrival brings the turn of all pairs that came earlier. */
    if (isNew) this.look(mint === SOL_MINT ? undefined : mint);
  }

  /** Stops on current prices, every second. After a break the candles of the gap are gone through first. */
  private watch() {
    const now = Date.now();
    /* Without current prices nothing is being watched, and that time is made up for later. */
    if (!this.priced()) return;
    if (this.missed === null && now - this.seen > AWAY_MS && this.state.positions.length) this.missed = this.seen;
    this.seen = now;
    if (this.missed !== null) {
      if (this.state.positions.length && ![...this.held(), SOL_MINT].every(this.upToDate)) return;
      const from = this.missed;
      this.missed = null;
      /* The candle still open now hides what happened in it before the return. It is read once it closes. */
      if (this.state.positions.length) this.tail = { bar: Math.floor(now / BAR) * BAR, levels: this.state.positions.map(({ id, mint, stop, take }) => ({ id, mint, stop, take })) };
      if (this.state.positions.length) this.commit(catchUp(this.state, this.feed, from));
    }
    this.commit(engine.manage(this.state, this.feed.market()));
    this.closeTail(now);
  }
  private tail: { bar: number; levels: { id: string; mint: string; stop: number; take: number }[] } | null = null;
  private closeTail(now: number) {
    const { tail } = this;
    if (!tail || now < tail.bar + BAR + 35_000) return;
    const open = tail.levels.filter((l) => this.state.positions.some((p) => p.id === l.id));
    if (!open.every((l) => this.upToDate(l.mint))) return;
    this.tail = null;
    this.commit(checkTail(this.state, this.feed.market(), open, (mint) => this.feed.tracks.get(mint)?.bars.find((b) => b.t === tail.bar)));
  }

  private watched = () => (this.state.limits.style === "scan" ? watchlist(this.feed.pairs) : []);
  private lines: ScanLine[] = [];
  private count = 0;
  private note(line: NewLine) {
    this.lines = [{ ...line, id: ++this.count, t: Date.now() } as ScanLine, ...this.lines].slice(0, LINES);
  }
  /** The coin being looked at and the next check for it. */
  private at: { mint: string; step: "price" | SignalStep | "cost" } | null = null;
  private last = "";
  /** The scanner: one check at a time, coin after coin, on what is known at that moment. */
  private async step() {
    const { state: s } = this;
    if (s.limits.style !== "scan" || !s.vault || !s.running || this.missed !== null || !this.priced() || Date.now() < s.pausedUntil) return void (this.at = null);
    if (!this.at) {
      const ready = this.watched().filter((p) => this.feed.feature(p.mint) && this.feed.price.has(p.mint));
      if (!ready.length) return;
      this.last = ready[(ready.findIndex((p) => p.mint === this.last) + 1) % ready.length].mint;
      this.at = { mint: this.last, step: "price" };
    }
    const { mint, step } = this.at;
    const m = this.feed.market();
    const q = m.quote(mint);
    this.at = null;
    if (!q?.features) return;
    const who = { mint, sym: q.sym };
    const held = s.positions.find((p) => p.mint === mint);
    if (held) this.note({ ...who, step: "held", ok: true, value: (held.units * q.price) / held.cost - 1 });
    else if (step === "price") {
      const ok = m.now - q.at <= engine.STALE_MS;
      this.note({ ...who, step, ok, value: q.price });
      if (ok) this.at = { mint, step: SCAN_STEPS[0] };
    } else if (step !== "cost") {
      const r = signalStep(step, q.features);
      this.note({ ...who, step, ...r });
      if (r.ok) this.at = { mint, step: SCAN_STEPS[SCAN_STEPS.indexOf(step) + 1] ?? "cost" };
    } else await this.enter(mint);
    this.changed();
  }
  /** Asks for a real quote, then lets the engine check the trade and open it. */
  private async enter(mint: string) {
    await Promise.race([this.feed.depthOf(mint, 10 * 60_000).catch(() => null), new Promise((r) => setTimeout(r, 10_000))]);
    /* The person may have stopped the bot or the prices may have gone while the quote was on its way. */
    const { state: s } = this;
    if (this.gone || !s.vault || !s.running || s.limits.style !== "scan" || this.missed !== null || !this.priced()) return;
    const m = this.feed.market();
    const q = m.quote(mint);
    const pair = this.feed.pairs.find((p) => p.mint === mint);
    if (!q?.features || !pair) return;
    const who = { mint, sym: q.sym };
    const value = engine.equity(s, m);
    const size = scanSize(s.limits, value, s.vault.USDC);
    const cost = q.impact("buy", size);
    const ok = cost * 100 <= s.limits.maxSlippagePct;
    this.note({ ...who, step: "cost", ok, value: cost });
    if (!ok) return;
    const proposals = ruleProposals([{ pair: { ...pair, price: q.price }, f: q.features, spreadPct: cost * 100, held: false }], value, s.limits);
    if (proposals[0].action !== "buy") return;
    const next = engine.runCycle(s, s.lastCycle + 0.0001, "rules", proposals, m);
    const [d] = next.decisions;
    if (d.outcome === "opened") {
      this.note({ ...who, step: "opened", ok: true, value: d.sizeUsd });
      return this.commit(next);
    }
    this.note({ ...who, step: "blocked", ok: false, why: d.checks.filter((c) => !c.ok).map((c) => c.id) });
    /* The scanner comes back every minute or so. The journal needs the same refusal only once in a while. */
    const before = s.decisions.find((x) => x.mint === mint);
    if (before?.outcome !== "blocked" || m.now - before.t > BAR) this.commit(next);
  }

  /** Every quarter hour, half a minute after the candle closes, so that each pair has a price from the new one. */
  private async cycle() {
    const now = Date.now();
    const cycle = Math.floor(now / BAR);
    if (this.state.limits.style === "scan" || !this.state.running || this.missed !== null || !this.priced() || cycle <= this.state.lastCycle || now % BAR < 35_000) return;
    this.turn = this.turn.then(() => this.decide(cycle)).catch(() => {});
    await this.turn;
  }
  /** A pair whose data has just arrived is judged at once instead of at the next quarter hour. No mint means all pairs. */
  private look(mint = "") {
    this.asked.add(mint);
    this.turn = this.turn.then(async () => {
      /* Pairs that came while an earlier decision was waiting are judged together. */
      const asked = this.asked;
      if (!asked.size) return;
      this.asked = new Set();
      const { running, lastCycle, limits } = this.state;
      if (limits.style === "scan" || !running || this.gone || this.missed !== null || !this.priced() || !this.feed.feature(SOL_MINT) || Math.floor(Date.now() / BAR) > lastCycle) return;
      await this.decide(lastCycle + 0.0001, asked.has("") ? undefined : asked);
    }).catch(() => {});
  }
  private asked = new Set<string>();
  /** Decisions wait for each other, so two of them never spend the same money. */
  private turn: Promise<void> = Promise.resolve();
  private async decide(cycle: number, only?: Set<string>) {
    this.thinking = true;
    this.changed();
    try {
      const { limits } = this.state;
      const pick = () => this.feed.candidates(this.state).filter((c) => !only || only.has(c.pair.mint));
      /* The rebound rule needs the real cost to decide, so it asks before proposing anything. */
      const wanted = (limits.style === "rebound" ? pick().filter((c) => !c.held && c.f.hour).map((c) => c.pair) : ruleProposals(pick(), 0, limits).filter((p) => p.action === "buy")).slice(0, 4);
      /* Quotes that do not come in time are replaced by an estimate from the pool's liquidity. A rebound trade lasts a day, so it can wait longer for them. */
      const quotes = (async () => {
        for (const p of wanted) await this.feed.depthOf(p.mint, 10 * 60_000).catch(() => null);
      })();
      await Promise.race([quotes, new Promise((r) => setTimeout(r, limits.style === "rebound" ? 45_000 : 10_000))]);
      const m = this.feed.market();
      this.commit(engine.runCycle(this.state, cycle, "rules", ruleProposals(pick(), engine.equity(this.state, m), this.state.limits), m));
    } finally {
      this.thinking = false;
    }
  }

  private phase(): Phase {
    const { state: s } = this;
    if (!s.vault || !s.running) return "off";
    if (this.thinking) return "think";
    if (Date.now() < s.pausedUntil) return "wait";
    return s.positions.length && s.limits.style !== "scan" ? "hold" : "scan";
  }
  private changed() {
    if (!this.feed.pairs.length && !this.problems.size) return;
    this.current = { mode: "live", now: Date.now(), rows: this.feed.rows(), state: this.state, phase: this.phase(), analyst: "rules", problem: this.gone ? "elsewhere" : this.priced() || Date.now() - this.born < 25_000 ? null : ([...this.problems.values()][0] ?? "prices"), pending: this.feed.pending, scan: this.state.limits.style === "scan" ? this.lines : undefined };
    this.listeners.forEach((f) => f());
  }
  /** Another tab has taken the account over, or the page moves to other data. */
  private leave(why?: "elsewhere") {
    if (this.gone) return;
    if (!why) this.saveAll();
    this.gone = true;
    this.lab.halt();
    this.timers.forEach(clearInterval);
    removeEventListener("pagehide", this.saveAll);
    this.release();
    if (why) this.changed();
  }

  /** Current SOL price, or null while there is none fresh enough. */
  solPrice = () => (this.priced() ? this.feed.price.get(SOL_MINT)!.v : null);
  /** Opens the visitor's account with this many dollars and starts the bot. Its history begins at this moment. */
  begin(usd: number) {
    if (this.gone || this.state.vault || !this.priced() || !(usd >= START_RANGE[0] && usd <= START_RANGE[1])) throw new Error("not ready");
    const m = this.feed.market();
    const { limits } = this.state;
    const empty = engine.emptyState();
    /* A daily limit in dollars means little until the balance is known, so it starts at a tenth of it. */
    const own = limits.style === "scan" && limits.maxDailyLossUsd === engine.SCAN_LIMITS.maxDailyLossUsd ? { ...limits, maxDailyLossUsd: dayLimit(usd) } : limits;
    this.lines = [];
    this.commit({ ...engine.deposit({ ...empty, wallet: { ...empty.wallet, USDC: Math.max(empty.wallet.USDC, usd) }, limits: own }, "USDC", usd, m), running: true, lastCycle: Math.floor(m.now / BAR) });
    this.look();
  }

  view = () => this.current;
  subscribe(f: () => void) {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }
  async act(a: Action) {
    if (this.gone || !this.priced() || this.missed !== null) throw new Error("not ready");
    const { limits, moves } = this.state;
    this.commit(apply(this.state, a, this.feed.market()));
    /* The daily limit that followed the old balance will follow the new one. */
    if (a.type === "reset" && moves.length && limits.maxDailyLossUsd === dayLimit(moves[moves.length - 1].usd)) this.commit({ ...this.state, limits: { ...limits, maxDailyLossUsd: engine.PRESET[limits.style].maxDailyLossUsd } });
  }
  candles(mint: string, tf: Tf): Candle[] | null {
    if (this.open !== mint) {
      this.open = mint;
      if (this.feed.needsHistory(mint) && this.missed === null) this.feed.want(mint);
    }
    this.openAt = Date.now();
    const tr = this.feed.tracks.get(mint);
    if (!tr || this.feed.needsHistory(mint)) return null;
    const cs = tr.form ? fillGaps([...tr.bars, tr.form], BAR) : tr.bars;
    return tf === "15m" ? cs : aggregate(cs, TF_MS[tf]);
  }
  depth(mint: string) {
    const d = this.feed.knownDepth(mint);
    if (!this.gone && !this.busy.has("depth") && Date.now() - (d?.t ?? 0) > 60_000 && this.feed.price.has(mint)) {
      this.busy.add("depth");
      void this.feed.depthOf(mint).then(() => this.changed(), () => {}).finally(() => setTimeout(() => this.busy.delete("depth"), 5_000));
    }
    return d;
  }
  trades(mint: string) {
    const e = this.tape.get(mint) ?? { at: 0, busy: false, value: null };
    this.tape.set(mint, e);
    if (!this.gone && !e.busy && Date.now() - e.at > 60_000 && this.feed.pools[mint]) {
      e.busy = true;
      void fetchTrades(this.feed.pools[mint], mint).then((v) => (e.value = v.slice(0, 60)), () => {}).finally(() => {
        e.busy = false;
        e.at = Date.now();
        this.changed();
      });
    }
    return e.value;
  }
  stop() {
    this.leave();
  }
}

/** Runs the stops and targets of open positions through the candles since `from`. It never opens a trade. */
export function catchUp(s: engine.State, feed: Pick<Feed, "pairs" | "tracks">, from: number, now = Date.now()): engine.State {
  const mints = new Set([...s.positions.map((p) => p.mint), SOL_MINT]);
  const pairs = feed.pairs.filter((p) => mints.has(p.mint) && feed.tracks.has(p.mint));
  if (!pairs.some((p) => p.mint === SOL_MINT)) return s;
  const rec = new Recording(build(now, pairs, Object.fromEntries(pairs.map((p) => [p.mint, feed.tracks.get(p.mint)!.bars])), {}, {}, 1_000));
  return { ...rec.advance({ ...s, running: false }, from, rec.end), running: s.running };
}

/** Closes positions whose stop or target, as it stood on return, was touched inside a candle that has now closed. If both were, the stop counts. */
export function checkTail(s: engine.State, m: engine.Market, levels: { id: string; mint: string; stop: number; take: number }[], candle: (mint: string) => Candle | undefined): engine.State {
  return levels.reduce((a, l) => {
    const c = candle(l.mint);
    const hit = !c ? null : c.l <= l.stop ? (["stop", l.stop] as const) : c.h >= l.take ? (["take", l.take] as const) : null;
    if (!hit) return a;
    const at: engine.Market = { ...m, quote: (mint) => { const q = m.quote(mint); return q && mint === l.mint ? { ...q, price: hit[1] } : q; } };
    return engine.closePosition(a, l.id, at, hit[0]);
  }, s);
}
