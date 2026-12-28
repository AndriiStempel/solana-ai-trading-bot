import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Feed } from "../market/feed";
import { fetchCandles, fetchTrades, geckoBacklog, type Interval } from "../market/gecko";
import { fetchPairs } from "../market/jupiter";
import { ruleProposals } from "../terminal/analyst";
import * as engine from "../terminal/engine";
import { BAR } from "../terminal/signals";
import type { Candle, Trade } from "../terminal/types";
import { SOL_MINT, type Phase } from "../terminal/world";
import { claudeProposals, claudeReady } from "./claude";
import { grokProposals, grokReady } from "./grok";

/** Claude decides when both keys are set, unless ANALYST=grok. */
const analyst = (): engine.Author => (grokReady() && (process.env.ANALYST === "grok" || !claudeReady()) ? "grok" : claudeReady() ? "claude" : "rules");

const DIR = process.env.DATA_DIR ?? "data/live";
const TTL: Record<Interval, number> = { "1m": 30_000, "5m": 60_000, "15m": 120_000, "1h": 300_000, "4h": 600_000, "1d": 1_800_000 };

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
  private feed = new Feed(load("pools") ?? {});
  state: engine.State = engine.restore(load("state")) ?? engine.emptyState();
  thinking = false;
  problem: string | null = null;
  private candleCache = new Map<string, Cached<Candle[]>>();
  private tradeCache = new Map<string, Cached<Trade[]>>();
  private busy = new Set<string>();
  private open = SOL_MINT;
  private openAt = 0;

  constructor() {
    for (const [mint, bars] of Object.entries(load<Record<string, Candle[]>>("bars") ?? {})) this.feed.setBars(mint, bars);
    this.every(15 * 60_000, "pairs", () => this.refreshPairs());
    this.every(30_000, "prices", () => this.feed.refreshPrices(this.feed.pairs.map((p) => p.mint)));
    this.every(10_000, "open", async () => {
      if (Date.now() - this.openAt < 60_000) await this.feed.refreshPrices([this.open]);
    });
    this.every(1_000, "history", async () => void (await this.feed.backfill()));
    /* Stops have their own timer, so a slow model or data source cannot hold them up. */
    this.every(2_000, "stops", async () => this.commit(engine.manage(this.state, this.feed.market())));
    this.every(2_000, "cycle", () => this.cycle());
    this.every(120_000, "save", async () => save("bars", Object.fromEntries([...this.feed.tracks].map(([k, v]) => [k, v.bars.slice(-300)]))));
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
    await this.feed.renew(await fetchPairs(), this.state.positions.map((p) => p.mint));
    if (await this.feed.findPools()) save("pools", this.feed.pools);
  }

  private commit(next: engine.State) {
    if (next === this.state) return;
    this.state = next;
    save("state", next);
  }

  private async cycle() {
    if (!this.feed.pairs.length) return;
    const now = Date.now();
    const cycle = Math.floor(now / BAR);
    /* Half a minute after the bar closes, so that every pair has a price from the new bar. */
    if (!this.state.running || cycle <= this.state.lastCycle || now % BAR < 35_000) return;
    this.thinking = true;
    try {
      const list = this.feed.candidates(this.state);
      for (const c of list) await this.feed.depthOf(c.pair.mint, 10 * 60_000);
      const equity = engine.equity(this.state, this.feed.market());
      const { maxTradeUsd, sideways } = this.state.limits;
      const by = analyst();
      let proposals = ruleProposals(list, equity, this.state.limits);
      if (by !== "rules" && list.length) {
        try {
          proposals = await (by === "grok" ? grokProposals : claudeProposals)(list, { equity, cash: this.state.vault?.USDC ?? 0, maxTradeUsd, marketRegime: this.feed.feature(SOL_MINT)?.regime ?? "unknown", sideways });
        } catch (e) {
          proposals = [];
          this.problem = `${by}: ${e instanceof Error ? e.message : e}`;
        }
      }
      this.commit(engine.runCycle(this.state, cycle, by, proposals, this.feed.market()));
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
    return {
      mode: "live" as const, now: Date.now(), rows: this.feed.rows(), state: { ...this.state, equity: this.state.equity.slice(-600), decisions: this.state.decisions.slice(0, 60), closed: this.state.closed.slice(0, 200) }, phase: this.phase(),
      analyst: analyst(), problem: this.problem, pending: this.feed.pending,
    };
  }

  focus(mint: string) {
    if (!this.feed.pairs.some((p) => p.mint === mint)) return false;
    this.open = mint;
    this.openAt = Date.now();
    return true;
  }

  async candles(mint: string, tf: Interval): Promise<Candle[]> {
    const id = `${mint}:${tf}`;
    const hit = this.candleCache.get(id);
    if (hit && Date.now() - hit.at < TTL[tf]) return hit.value;
    if (hit && geckoBacklog() > 0) return hit.value;
    if (!this.feed.pools[mint]) return [];
    const value = await fetchCandles(this.feed.pools[mint], mint, tf, 500);
    this.candleCache.set(id, { at: Date.now(), value });
    if (this.candleCache.size > 300) this.candleCache.delete(this.candleCache.keys().next().value!);
    return value;
  }

  depthOf = (mint: string) => this.feed.depthOf(mint);

  async trades(mint: string): Promise<Trade[]> {
    const hit = this.tradeCache.get(mint);
    if (hit && (Date.now() - hit.at < 45_000 || geckoBacklog() > 0)) return hit.value;
    if (!this.feed.pools[mint]) return [];
    const value = (await fetchTrades(this.feed.pools[mint], mint)).slice(0, 60);
    this.tradeCache.set(mint, { at: Date.now(), value });
    return value;
  }

  act(change: (s: engine.State, m: engine.Market) => engine.State) {
    this.commit(change(this.state, this.feed.market()));
  }
}

const shared = globalThis as { __live?: Live };
/** One feed per server process. A hosted copy (Vercel) has no lasting process: there each visitor's bot runs in their browser. */
export const live = () => {
  if (process.env.VERCEL) throw new Error("live mode is off on this host");
  return (shared.__live ??= new Live());
};
