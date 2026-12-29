// Runs the Dec 21+ window twice on one shared account: longs only (the published rule) and longs + the
// mirror short rule (rules.shorts), with everything else identical. Writes public/window-shorts.json.
// The mirror rule shorts a coin after a rise as sharp as the fall the rebound buys, with the same hold,
// stop and target and a borrow cost. Nothing is tuned; the result is whatever it is. These days were
// already used as a test window, so this is not a fresh out-of-sample check.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { type Closed, REBOUND_LIMITS } from "../lib/terminal/engine";
import { RULES, SHORT_BORROW_PER_HOUR } from "../lib/terminal/rules";
import { build, unpack, type Snapshot } from "../lib/terminal/snapshot";
import type { Candle } from "../lib/terminal/types";
import { BAR } from "../lib/terminal/signals";
import { backtest, Recording, SOL_MINT } from "../lib/terminal/world";

const read = <T>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;
const snap = read<Snapshot>("public/snapshot.json");
const tradable = snap.pairs.filter((p) => !p.block);
const SINCE = Date.UTC(2026, 11, 21);
const HOUR = 3_600_000;
const r2 = (x: number) => Math.round(x * 100) / 100;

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

const mapTrade = (c: Closed) => {
  const short = c.side === "short";
  const hours = Math.max(0, (c.closedAt - c.openedAt) / HOUR);
  const slip = short
    ? c.units * ((c.quoted - c.entry) + (c.exit - c.exitQuoted))
    : c.units * ((c.entry - c.quoted) + (c.exitQuoted - c.exit));
  const borrow = short ? c.units * c.entry * SHORT_BORROW_PER_HOUR * hours : 0;
  return {
    sym: c.sym, side: short ? ("short" as const) : ("long" as const),
    openedAt: c.openedAt, closedAt: c.closedAt, entry: c.entry, exit: c.exit, units: c.units,
    cost: r2(c.cost), fees: r2(slip + 2 * 0.0005 + borrow), pnl: r2(c.pnl), pnlPct: c.pnl / c.cost,
    reason: c.reason, strategy: c.strategy, open: c.reason === "manual",
  };
};

function runOne(shorts: boolean) {
  const { from, to, start, curve, closed, ret } = backtest(since(), REBOUND_LIMITS, { ...RULES, shorts });
  const DAY = 86_400_000;
  const at = (t: number) => curve.findLast((c) => c.t <= t) ?? { bot: start, hold: start };
  const days = Array.from({ length: Math.ceil((to - from) / DAY) }, (_, i) => {
    const [a, b] = [from + i * DAY, Math.min(to, from + (i + 1) * DAY)];
    return {
      t: a, to: b, pnl: r2(at(b).bot - at(a).bot), hold: r2(at(b).hold - at(a).hold), value: r2(at(b).bot),
      opened: closed.filter((c) => c.openedAt > a && c.openedAt <= b).length,
      closed: closed.filter((c) => c.closedAt > a && c.closedAt <= b && c.reason !== "manual").length,
      openAtEnd: closed.filter((c) => c.openedAt <= b && c.closedAt > b).length,
    };
  });
  return {
    start, from, to, end: r2(curve.at(-1)!.bot), ret,
    longs: closed.filter((c) => c.side !== "short").length,
    shorts: closed.filter((c) => c.side === "short").length,
    curve: curve.map((c) => ({ t: c.t, bot: r2(c.bot), hold: r2(c.hold) })),
    trades: closed.map(mapTrade).sort((a, b) => a.openedAt - b.openedAt),
    days,
  };
}

const longsOnly = runOne(false);
const combined = runOne(true);
const out = { made: Date.now(), start: longsOnly.start, from: longsOnly.from, to: longsOnly.to, longsOnly, combined };
writeFileSync("public/window-shorts.json", JSON.stringify(out));
console.log(
  `longsOnly: end $${longsOnly.end} ret ${(longsOnly.ret * 100).toFixed(2)}% trades L${longsOnly.longs}/S${longsOnly.shorts}`,
  `\ncombined : end $${combined.end} ret ${(combined.ret * 100).toFixed(2)}% trades L${combined.longs}/S${combined.shorts}`,
  `\nREGRESSION CHECK longs-only end should be $10118 and 8 long trades:`, longsOnly.end === 10118 && longsOnly.longs === 8 && longsOnly.shorts === 0 ? "PASS" : "FAIL",
);
