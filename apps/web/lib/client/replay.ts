import { apply, type Action } from "../terminal/actions";
import { parseAnswer, buildPrompt, ANSWER_SHAPE } from "../terminal/analyst";
import * as engine from "../terminal/engine";
import { aggregate, fillGaps } from "../terminal/indicators";
import { BAR } from "../terminal/signals";
import type { Snapshot } from "../terminal/snapshot";
import type { Candle } from "../terminal/types";
import { Recording, type Phase } from "../terminal/world";
import { TF_MS, type Backend, type Tf, type View } from "./backend";

const KEY = "tradbot-replay-v6";
const TICK = 500;
export const SPEEDS = [15, 60, 300] as const;

/** True once per browser tab, so a reload does not count as a new visit. */
function newVisit(): boolean {
  try {
    if (sessionStorage.getItem("tradbot-visit")) return false;
    sessionStorage.setItem("tradbot-visit", "1");
  } catch {
    /* Storage is off, so nothing was saved either. */
  }
  return true;
}

let loading: Promise<Recording> | null = null;
/** The recording is shared by the replay and the backtest and is fetched once. */
export const recording = (url: string) =>
  (loading ??= fetch(url).then(async (r) => {
    if (!r.ok) throw new Error("snapshot");
    return new Recording((await r.json()) as Snapshot);
  }).catch((e) => {
    loading = null;
    throw e;
  }));

/** Plays recorded real prices through the same engine the server runs. */
export class ReplayBackend implements Backend {
  readonly tfs: Tf[] = ["15m", "1h", "4h", "1d"];
  speed: number = 60;
  playing = true;
  /** This is a new visit, so the page says that the bot started by itself. */
  readonly greets: boolean;
  now: number;
  private state: engine.State;
  private current: View;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval>;
  private last = performance.now();
  private saved = 0;
  private asking = false;
  private closed = new Map<string, { i: number; tf: Tf; bars: Candle[] }>();

  constructor(readonly rec: Recording) {
    const old = this.load();
    this.now = old?.now ?? 0;
    this.state = old?.state ?? engine.emptyState();
    /* Every visit shows a working bot. A stop pressed by the visitor holds until they leave. */
    this.greets = newVisit();
    if (this.greets && old) {
      if (this.ended || !this.state.vault) this.seed();
      else this.state = { ...this.state, running: true };
    }
    if (!old) this.seed();
    this.current = this.build();
    this.timer = setInterval(() => this.tick(), TICK);
    addEventListener("pagehide", this.leave);
  }

  private load(): { now: number; state: engine.State } | null {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
      return v?.id === this.rec.end && v.state?.version === 4 && v.now >= this.rec.start && v.now <= this.rec.end ? v : null;
    } catch {
      return null;
    }
  }
  /** A reload keeps the trades of the last seconds. */
  private leave = () => this.save();
  private save() {
    this.saved = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify({ id: this.rec.end, now: this.now, state: { ...this.state, equity: this.state.equity.slice(-800), decisions: this.state.decisions.slice(0, 120) } }));
    } catch {
      /* Private mode or a full quota: the replay works, it only forgets on reload. */
    }
  }

  /**
   * A new account opens a day before the recording ends, with no trades behind it. The day is fixed and does not depend on results.
   * With `week` the bot has already traded the whole recording up to that day.
   */
  private seed(week = false) {
    const { rec } = this;
    this.now = rec.end - 24 * 4 * BAR;
    const from = week ? rec.start : this.now;
    const s = engine.mark({ ...engine.deposit(engine.emptyState(), "USDC", 8_000, rec.market(from)), running: true }, rec.market(from));
    this.state = week ? rec.advance(s, from, this.now) : s;
  }

  private phase(): Phase {
    const { state: s } = this;
    if (!s.vault || !s.running) return "off";
    if (this.asking) return "think";
    if (this.now < s.pausedUntil) return "wait";
    const x = (this.now % BAR) / BAR;
    if (x > 0.78) return "think";
    return x > 0.5 || !s.positions.length ? "scan" : "hold";
  }
  private build(): View {
    return { mode: "replay", now: this.now, rows: this.rec.rows(this.now), state: this.state, phase: this.phase(), analyst: "rules", problem: null, pending: 0 };
  }
  private changed() {
    this.current = this.build();
    this.listeners.forEach((f) => f());
  }
  private tick() {
    const t = performance.now();
    const passed = Math.min(1_000, t - this.last);
    this.last = t;
    if (!this.playing || this.asking || this.now >= this.rec.end || document.visibilityState === "hidden") return;
    const to = Math.min(this.rec.end, this.now + passed * this.speed);
    this.state = this.rec.advance(this.state, this.now, to);
    this.now = to;
    if (Date.now() - this.saved > 10_000) this.save();
    this.changed();
  }

  get ended() {
    return this.now >= this.rec.end;
  }
  set(change: { speed?: number; playing?: boolean }) {
    Object.assign(this, change);
    this.changed();
  }
  restart(week = false) {
    this.seed(week);
    this.playing = true;
    this.save();
    this.changed();
  }

  candidates = () => this.rec.candidates(this.state, this.now);
  /** Stops the clock, lets Claude judge the current shortlist and puts its answer through the risk checks. */
  async ask(lang: "uk" | "en", send: (prompt: string) => Promise<unknown>): Promise<number> {
    const list = this.candidates();
    if (!list.length) return 0;
    this.asking = true;
    this.changed();
    try {
      const m = this.rec.market(this.now);
      const { system, user } = buildPrompt(list, { equity: engine.equity(this.state, m), cash: this.state.vault?.USDC ?? 0, marketRegime: m.regime ?? "unknown", sideways: this.state.limits.sideways }, lang);
      const answer = parseAnswer(await send(`${system}\n\nAnswer with JSON only, in this shape:\n${ANSWER_SHAPE}\n\nData:\n${user}`), list, this.state.limits.maxTradeUsd);
      /* A half step sits between two scheduled cycles, so the next one still runs. */
      const cycle = Math.max(this.state.lastCycle, Math.floor(this.now / BAR)) + 0.001;
      this.state = engine.runCycle(this.state, cycle, "claude", answer, m);
      this.save();
      return answer.length;
    } finally {
      this.asking = false;
      this.last = performance.now();
      this.changed();
    }
  }

  view = () => this.current;
  subscribe(f: () => void) {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }
  async act(a: Action) {
    this.state = apply(this.state, a, this.rec.market(this.now));
    this.save();
    this.changed();
  }
  candles(mint: string, tf: Tf): Candle[] {
    const tr = this.rec.tracks.get(mint);
    if (!tr) return [];
    const i = this.rec.index(tr, this.now);
    const form = this.rec.forming(tr, this.now);
    if (!form) return [];
    let done = this.closed.get(mint);
    if (!done || done.i !== i || done.tf !== tf) this.closed.set(mint, (done = { i, tf, bars: tr.bars.slice(0, i) }));
    const cs = fillGaps([...done.bars, form], BAR);
    return tf === "15m" ? cs : aggregate(cs, TF_MS[tf]);
  }
  depth = (mint: string) => this.rec.depth[mint] ?? null;
  trades = (mint: string) => (this.rec.snap.trades[mint] ?? []).map(([t, buy, usd, price], i) => ({ t, side: buy ? ("buy" as const) : ("sell" as const), usd, price, id: String(i) }));
  stop() {
    clearInterval(this.timer);
    removeEventListener("pagehide", this.leave);
    this.save();
  }
}
