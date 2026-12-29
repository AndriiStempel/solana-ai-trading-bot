// Re-runs ONLY the Dec 21+ window of the real backtest (same inputs as scripts/experiment.ts `since()`),
// and writes public/window.json with the real equity curve and the real closed trades, for the
// backtest page's balance chart and trade list. Nothing is invented. Positions still open at the
// window's end are force-closed by the engine with reason "manual"; those rows are marked `open: true`
// (shown at their mark price). The long-history figures stay in experiment.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { REBOUND_LIMITS } from "../lib/terminal/engine";
import { build, unpack, type Snapshot } from "../lib/terminal/snapshot";
import type { Candle } from "../lib/terminal/types";
import { BAR } from "../lib/terminal/signals";
import { backtest, Recording, SOL_MINT } from "../lib/terminal/world";
import { tradeCosts } from "../lib/terminal/review";

const read = <T>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;
const snap = read<Snapshot>("public/snapshot.json");
const tradable = snap.pairs.filter((p) => !p.block);
const SINCE = Date.UTC(2026, 11, 21);

/** Exact copy of experiment.ts `since()`: candles from midnight UTC on 21 Dec 2026 to the end of the recording. */
function since() {
  const bars: Record<string, Candle[]> = {};
  for (const p of tradable) {
    const own = snap.bars[p.mint] ? unpack(snap.bars[p.mint]) : [];
    const f = `data/past/${p.mint}.1.json`;
    const seen = new Set(own.map((c) => c.t));
    bars[p.mint] = [...(existsSync(f) ? read<Candle[]>(f).filter((c) => !seen.has(c.t)) : []), ...own].sort((a, b) => a.t - b.t);
  }
  const end = bars[SOL_MINT].at(-1)!.t + BAR;
  const rec = new Recording(build(end + BAR, tradable, bars, snap.depth, {}, 2_000));
  return Object.assign(rec, { start: SINCE });
}

const { from, to, start, curve, closed } = backtest(since(), REBOUND_LIMITS);
const r2 = (x: number) => Math.round(x * 100) / 100;

const trades = closed
  .map((c) => ({
    sym: c.sym,
    side: "long" as const,
    openedAt: c.openedAt,
    closedAt: c.closedAt,
    entry: c.entry,
    exit: c.exit,
    units: c.units,
    cost: r2(c.cost),
    fees: r2(tradeCosts(c)),
    pnl: r2(c.pnl),
    pnlPct: c.pnl / c.cost,
    reason: c.reason,
    strategy: c.strategy,
    open: c.reason === "manual", // only the window-end closeAll uses "manual" -> was still open
  }))
  .sort((a, b) => a.openedAt - b.openedAt);

// Daily aggregates recomputed from THIS run so the chart, bars and table are mutually consistent.
const DAY = 86_400_000;
const at = (t: number) => curve.findLast((c) => c.t <= t) ?? { bot: start, hold: start };
const days = Array.from({ length: Math.ceil((to - from) / DAY) }, (_, i) => {
  const [a, b] = [from + i * DAY, Math.min(to, from + (i + 1) * DAY)];
  return {
    t: a,
    to: b,
    pnl: r2(at(b).bot - at(a).bot),
    hold: r2(at(b).hold - at(a).hold),
    value: r2(at(b).bot),
    opened: closed.filter((c) => c.openedAt > a && c.openedAt <= b).length,
    closed: closed.filter((c) => c.closedAt > a && c.closedAt <= b && c.reason !== "manual").length,
    openAtEnd: closed.filter((c) => c.openedAt <= b && c.closedAt > b).length,
  };
});

const out = {
  made: Date.now(),
  start,
  from,
  to,
  curve: curve.map((c) => ({ t: c.t, bot: r2(c.bot), hold: r2(c.hold) })),
  trades,
  days,
};
writeFileSync("public/window.json", JSON.stringify(out));
console.log(
  `trades=${trades.length} open=${trades.filter((t) => t.open).length} curve=${out.curve.length} days=${days.length}`,
  `\nfrom=${new Date(from).toISOString()} to=${new Date(to).toISOString()} start=$${start} end=$${r2(curve.at(-1)!.bot)}`,
  `\ndaily values:`, days.map((d) => d.value).join(", "),
);
