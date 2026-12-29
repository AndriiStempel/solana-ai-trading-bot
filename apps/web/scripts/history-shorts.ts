// Runs the full Jan 2025 - Nov 2026 history (same data as experiment.ts `older2025`) twice: longs only
// (must reproduce the published -67.11%) and longs + the mirror short rule, no tuning. Writes
// public/history-shorts.json for the backtest page's Full-history panel.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { REBOUND_LIMITS } from "../lib/terminal/engine";
import { impact } from "../lib/terminal/fills";
import { quality, type Quality } from "../lib/terminal/experiment";
import { REBOUND, RULES } from "../lib/terminal/rules";
import { build, unpack, type Snapshot } from "../lib/terminal/snapshot";
import type { Candle } from "../lib/terminal/types";
import { backtest, Recording, SOL_MINT } from "../lib/terminal/world";

const read = <T>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;
const snap = read<Snapshot>("public/snapshot.json");
const tradable = snap.pairs.filter((p) => !p.block);

/** Each hourly candle becomes four quarter-hour ones along its path, so the hourly closes stay exact. */
const quarters = (hours: Candle[]): Candle[] => hours.flatMap((h) => {
  const path = h.c >= h.o ? [h.o, h.l, h.h, h.c] : [h.o, h.h, h.l, h.c];
  const at = (x: number) => { const k = Math.min(2, Math.floor(x)); return path[k] + (path[k + 1] - path[k]) * (x - k); };
  return [0, 1, 2, 3].map((i) => {
    const seen = [at(i * 0.75), at((i + 1) * 0.75), ...[1, 2].filter((x) => x > i * 0.75 && x < (i + 1) * 0.75).map(at)];
    return { t: h.t + i * 900_000, o: seen[0], h: Math.max(...seen), l: Math.min(...seen), c: seen[1], v: h.v / 4 };
  });
});

/** Exact copy of experiment.ts `older2025()`. */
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

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
type Hist = { ret: number; trades: number; longs: number; shorts: number; wins: number; winRate: number; avgWin: number; avgLoss: number; drawdown: number; sharpe: number; quality: Quality };

function runOne(shorts: boolean): Hist {
  const { ret, drawdown, closed, curve } = backtest(older2025(), REBOUND_LIMITS, { ...RULES, shorts });
  const shares = closed.map((c) => c.pnl / c.cost);
  const hourly = curve.slice(0, -1).map((c) => c.bot);
  const q = quality(hourly, closed.map((c) => c.pnl));
  return {
    ret, drawdown, trades: closed.length,
    longs: closed.filter((c) => c.side !== "short").length,
    shorts: closed.filter((c) => c.side === "short").length,
    wins: closed.filter((c) => c.pnl > 0).length,
    winRate: closed.length ? closed.filter((c) => c.pnl > 0).length / closed.length : 0,
    avgWin: mean(shares.filter((x) => x > 0)), avgLoss: mean(shares.filter((x) => x <= 0)),
    sharpe: q.sharpe, quality: q,
  };
}

console.log("running longs-only (17 months)...");
const longsOnly = runOne(false);
console.log("running longs + shorts (17 months)...");
const combined = runOne(true);
writeFileSync("public/history-shorts.json", JSON.stringify({ made: Date.now(), longsOnly, combined }));
const pct = (x: number) => (x * 100).toFixed(2) + "%";
console.log(
  `longsOnly: ret ${pct(longsOnly.ret)} trades ${longsOnly.trades} (L${longsOnly.longs}/S${longsOnly.shorts}) winRate ${pct(longsOnly.winRate)} dd ${pct(longsOnly.drawdown)} sharpe ${longsOnly.sharpe.toFixed(2)}`,
  `\ncombined : ret ${pct(combined.ret)} trades ${combined.trades} (L${combined.longs}/S${combined.shorts}) winRate ${pct(combined.winRate)} dd ${pct(combined.drawdown)} sharpe ${combined.sharpe.toFixed(2)}`,
  `\nREGRESSION longs-only should be about -67.11%:`, Math.abs(longsOnly.ret - -0.6711) < 0.005 ? "PASS" : `CHECK (${pct(longsOnly.ret)})`,
);
