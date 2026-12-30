// Compares the first rules with the new ones and writes public/experiment.json.
// "week" is the recording the first rules were judged on, "december" the three weeks before it. Sideways trades were
// switched off because of those two, so only "november" is a fair test of that choice. It has now been used too.
// The bold style came last of all, with its thresholds fixed before its first run.
// The rebound style was tuned on these three spans and then run once on "unseen", May to November (checks/dip-plan.md).
// The limit of 18 positions came after all three, so none of them is a fair test of it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { BOLD_LIMITS, DEFAULT_LIMITS, REBOUND_LIMITS, SIX_LIMITS, type Limits, type Strategy } from "../lib/terminal/engine";
import { impact } from "../lib/terminal/fills";
import { luck, quality, type Experiment, type Quality, type Day, type Outcome, type Span } from "../lib/terminal/experiment";
import { atrPct, ema, macd, rsi } from "../lib/terminal/indicators";
import { review } from "../lib/terminal/review";
import { OLD_RULES, REBOUND, RULES, type Rules } from "../lib/terminal/rules";
import { build, unpack, type Snapshot } from "../lib/terminal/snapshot";
import type { Candle } from "../lib/terminal/types";
import { BAR } from "../lib/terminal/signals";
import { backtest, Recording, SOL_MINT } from "../lib/terminal/world";

const read = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
const snap = read<Snapshot>("public/snapshot.json");
const tradable = snap.pairs.filter((p) => !p.block);
/** Joins the given pages of older candles into one recording that ends where SOL ends. */
const older = (pages: number[]) => {
  const past: Record<string, Candle[]> = {};
  for (const p of tradable) {
    const cs = pages.flatMap((page) => { const f = `data/past/${p.mint}.${page}.json`; return existsSync(f) ? read<Candle[]>(f) : []; });
    if (cs.length) past[p.mint] = cs;
  }
  return new Recording(build(past[SOL_MINT].at(-1)!.t + 900_000, tradable, past, snap.depth, {}, 2_000));
};
const spans: Record<Span, Recording> = { november: older([4, 3]), december: older([2, 1]), week: new Recording(snap) };

/** Each hourly candle becomes four quarter-hour ones along its open, extremes and close, so the hourly closes stay exact. */
const quarters = (hours: Candle[]): Candle[] => hours.flatMap((h) => {
  const path = h.c >= h.o ? [h.o, h.l, h.h, h.c] : [h.o, h.h, h.l, h.c];
  const at = (x: number) => { const k = Math.min(2, Math.floor(x)); return path[k] + (path[k + 1] - path[k]) * (x - k); };
  return [0, 1, 2, 3].map((i) => {
    const seen = [at(i * 0.75), at((i + 1) * 0.75), ...[1, 2].filter((x) => x > i * 0.75 && x < (i + 1) * 0.75).map(at)];
    return { t: h.t + i * 900_000, o: seen[0], h: Math.max(...seen), l: Math.min(...seen), c: seen[1], v: h.v / 4 };
  });
});
/** Hourly candles from before 10 November. */
function unseen() {
  const past: Record<string, Candle[]> = {};
  for (const p of tradable) {
    const hours = [4, 3, 2, 1].flatMap((page) => { const f = `data/holdout/${p.mint}.${page}.json`; return existsSync(f) ? read<Candle[]>(f) : []; });
    if (!hours.length) continue;
    past[p.mint] = quarters(hours);
  }
  return new Recording(build(past[SOL_MINT].at(-1)!.t + 900_000, tradable, past, snap.depth, {}, 20_000));
}

/** January 2025 to 27 May 2026: hourly Binance candles (checks/winrate-plan.md). Files named x-… are Solana coins of that time
 *  the bot does not follow today; they get the depth of the costliest coin the rebound style may buy. */
function older2025() {
  const cost = (p: (typeof tradable)[number]) => impact(snap.depth[p.mint], "buy", 1_000, p.liq) * 100;
  const model = tradable.filter((p) => cost(p) <= REBOUND.maxCostPct).sort((a, b) => cost(b) - cost(a))[0];
  const depth = { ...snap.depth };
  const past: Record<string, Candle[]> = {};
  const pairs = readdirSync("data/older").sort().map((f) => {
    const name = f.slice(0, -5);
    const p = name.startsWith("x-") ? { ...model, mint: name, sym: name.slice(2) } : tradable.find((x) => x.sym === name)!;
    if (name.startsWith("x-")) depth[name] = snap.depth[model.mint];
    past[p.mint] = quarters(read<Candle[]>(`data/older/${f}`));
    return p;
  });
  const rec = new Recording(build(past[SOL_MINT].at(-1)!.t + 900_000, pairs, past, depth, {}, 60_000));
  return Object.assign(rec, { start: Date.UTC(2025, 0, 1) });
}

/** From midnight UTC on the day Claude Opus 5.6 came out (anthropic.com, "Published Dec 21, 2026") to the end of the recording.
 *  The start date was asked for before the days were computed. The model takes no part in the trades. */
const SINCE = Date.UTC(2026, 11, 21);
function since() {
  const bars: Record<string, Candle[]> = {};
  for (const p of tradable) {
    const own = snap.bars[p.mint] ? unpack(snap.bars[p.mint]) : [];
    const f = `data/past/${p.mint}.1.json`;
    const seen = new Set(own.map((c) => c.t));
    bars[p.mint] = [...(existsSync(f) ? read<Candle[]>(f).filter((c) => !seen.has(c.t)) : []), ...own].sort((a, b) => a.t - b.t);
  }
  const end = bars[SOL_MINT].at(-1)!.t + BAR;
  /* The rebound signal compares a fall with the four days before it, so the bot gets that history, as it does live. */
  const rec = new Recording(build(end + BAR, tradable, bars, snap.depth, {}, 2_000));
  return Object.assign(rec, { start: SINCE });
}
/** What the account gained or lost on each UTC day, open positions included. */
function daily(): Day[] {
  const { from, to, curve, closed } = backtest(since(), REBOUND_LIMITS);
  if (from !== SINCE) throw new Error(`days start at ${new Date(from).toISOString()}`);
  const DAY = 86_400_000;
  const at = (t: number) => curve.findLast((c) => c.t <= t) ?? { bot: 10_000, hold: 10_000 };
  return Array.from({ length: Math.ceil((to - from) / DAY) }, (_, i) => {
    const [a, b] = [from + i * DAY, Math.min(to, from + (i + 1) * DAY)];
    return { t: a, to: b, pnl: at(b).bot - at(a).bot, hold: at(b).hold - at(a).hold, value: at(b).bot, trades: closed.filter((c) => c.closedAt > a && c.closedAt <= b).length };
  });
}

/** Full figures of every run, for the independent check in checks/verify.py. */
const runs: { hourly: number[]; pnl: number[]; quality: Quality }[] = [];
const run = (rec: Recording, rules: Rules, limits: Limits): Outcome => {
  const { ret, hold, drawdown, trades, wins, costs, closed, curve, from, to } = backtest(rec, limits, rules);
  const tally = (kind: Strategy) => { const own = closed.filter((c) => c.strategy === kind); return { trades: own.length, pnl: own.reduce((a, c) => a + c.pnl, 0) }; };
  const step = Math.max(1, Math.floor(curve.length / 200));
  const hourly = curve.slice(0, -1).map((c) => c.bot);
  const pnl = closed.map((c) => c.pnl);
  runs.push({ hourly, pnl, quality: quality(hourly, pnl) });
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
  const shares = closed.map((c) => c.pnl / c.cost);
  /* Whole calendar months, by the account value at their ends. */
  const month = (t: number) => new Date(t).toISOString().slice(0, 7);
  const ends = [...new Map(curve.map((c) => [month(c.t), c.bot])).values()];
  const months = ends.map((v, i) => v - (i ? ends[i - 1] : curve[0].bot)).filter((x) => x !== 0);
  return { avgWin: mean(shares.filter((x) => x > 0)), avgLoss: mean(shares.filter((x) => x <= 0)), months: [months.filter((x) => x > 0).length, months.length], ret, hold, drawdown, trades, wins, costs, quality: quality(hourly, pnl), from, to, review: review(closed), strategies: { scan: tally("scan"), trend: tally("trend"), range: tally("range"), rebound: tally("rebound") }, luck: luck(closed), curve: curve.filter((_, i) => i % step === 0 || i === curve.length - 1).map((c) => ({ t: c.t, bot: Math.round(c.bot), hold: Math.round(c.hold) })) };
};
/** The rest after losses came last, so the older runs stay as they were. */
const UNGUARDED = { ...RULES, guards: false };
const names = ["sizing", "edge", "regime", "groups", "pace", "guards"] as const;
const each = <T>(f: (rec: Recording) => T) => ({ november: f(spans.november), december: f(spans.december), week: f(spans.week) });
const all = (rules: Rules, limits = SIX_LIMITS) => each((rec) => run(rec, rules, limits));
const sideways = { ...SIX_LIMITS, sideways: true };
const later = unseen();
const long = older2025();
const near = () => { const was = { ...REBOUND }; Object.assign(REBOUND, { take: 0.03 }); const o = run(long, { ...RULES, near: true, swap: undefined }, REBOUND_LIMITS); Object.assign(REBOUND, was); return o; };
const out: Experiment = {
  days: daily(), long: { rebound: run(long, RULES, REBOUND_LIMITS), careful: run(long, RULES, DEFAULT_LIMITS).ret, bold: run(long, RULES, BOLD_LIMITS).ret, near: near() },
  made: Date.now(), pairs: spans.november.tracks.size, before: all(OLD_RULES), after: all(RULES, DEFAULT_LIMITS), bold: all(RULES, BOLD_LIMITS), rebound: all(RULES, REBOUND_LIMITS), unseen: run(later, RULES, REBOUND_LIMITS), kept: run(later, { ...RULES, swap: undefined }, REBOUND_LIMITS).ret, unguarded: all(UNGUARDED, DEFAULT_LIMITS), six: all(UNGUARDED), sideways: all(UNGUARDED, sideways),
  single: Object.fromEntries(names.map((n) => [n, each((rec) => run(rec, { ...OLD_RULES, [n]: true }, sideways).ret)])) as Experiment["single"],
};
writeFileSync("public/experiment.json", JSON.stringify(out));

const candles = [...spans.week.tracks.values()].filter((x) => x.bars.length > 300).map(({ bars, pair }) => {
  const c = bars.map((b) => b.c);
  /* Over one bar our ATR is the plain true range, which TA-Lib has too. */
  return { sym: pair.sym, bars: bars.map((b) => [b.h, b.l, b.c]), ema: ema(c, 20), rsi: rsi(c), macd: macd(c).hist, range: atrPct(bars, 1) };
});
writeFileSync("dist/verify.json", JSON.stringify({ runs, candles }));

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
for (const k of ["november", "december", "week"] as const) for (const w of ["before", "sideways", "six", "unguarded", "after", "bold", "rebound"] as const) {
  const r = out[w][k];
  console.log(k, w, pct(r.ret), "SOL", pct(r.hold), "drawdown", pct(r.drawdown), `${r.wins}/${r.trades}`, "costs", r.costs.toFixed(0), JSON.stringify(r.strategies), "luck", r.luck.join(), new Date(r.from).toISOString(), new Date(r.to).toISOString());
}
{ const r = out.unseen; console.log("unseen rebound", "without swaps", pct(out.kept), "months", r.months.join("/"), "avg", pct(r.avgWin), pct(r.avgLoss), pct(r.ret), "SOL", pct(r.hold), "drawdown", pct(r.drawdown), `${r.wins}/${r.trades}`, "costs", r.costs.toFixed(0), "luck", r.luck.join(), new Date(r.from).toISOString(), new Date(r.to).toISOString()); }
console.log("long", pct(out.long.rebound.ret), "SOL", pct(out.long.rebound.hold), "careful", pct(out.long.careful), "bold", pct(out.long.bold), "near", pct(out.long.near.ret), out.long.near.wins, out.long.near.trades, out.long.rebound.wins, out.long.rebound.trades);
for (const d of out.days) console.log("day", new Date(d.t).toISOString().slice(0, 10), d.pnl.toFixed(2), "SOL", d.hold.toFixed(2), d.value.toFixed(2), d.trades);
for (const n of names) console.log("only", n, pct(out.single[n].november), pct(out.single[n].december), pct(out.single[n].week));
console.log(out.pairs, "pairs");
