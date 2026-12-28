import type { Closed, Strategy } from "./engine";
import type { review } from "./review";
import type { Rules } from "./rules";

/** Hourly Sharpe ratio scaled to a year, dollars won per dollar lost, and the average win against the average loss. */
export type Quality = { sharpe: number; factor: number; payoff: number };
export function quality(values: number[], pnl: number[]): Quality {
  const steps = values.slice(1).map((v, i) => v / values[i] - 1);
  const mean = steps.reduce((a, x) => a + x, 0) / Math.max(1, steps.length);
  const spread = Math.sqrt(steps.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, steps.length - 1));
  const wins = pnl.filter((x) => x > 0);
  const losses = pnl.filter((x) => x < 0);
  const won = wins.reduce((a, x) => a + x, 0);
  const lost = -losses.reduce((a, x) => a + x, 0);
  return { sharpe: spread ? (mean / spread) * Math.sqrt(365 * 24) : 0, factor: lost ? won / lost : 0, payoff: wins.length && lost ? won / wins.length / (lost / losses.length) : 0 };
}

/** One UTC day of the test account: money gained or lost, the same for holding SOL, the value at its end and trades closed. */
export type Day = { t: number; to: number; pnl: number; hold: number; value: number; trades: number };
export type Outcome = { /** Average result of winning and of losing trades, as a share of the trade. */ avgWin: number; avgLoss: number; /** Months in profit, and all months with trades. */ months: number[]; from: number; to: number; ret: number; hold: number; drawdown: number; trades: number; wins: number; costs: number; quality: Quality; review: ReturnType<typeof review>; strategies: Record<Strategy, { trades: number; pnl: number }>; /** 95% range of the total when the same trades are drawn at random with repeats. */ luck: [number, number]; curve: { t: number; bot: number; hold: number }[] };
/** November was run last, after sideways trades were switched off because of the two December spans. */
export type Span = "november" | "december" | "week";
type Spans<T> = Record<Span, T>;
/** Result of scripts/experiment.ts, shown on the backtest page. */
export type Experiment = { made: number; pairs: number; before: Spans<Outcome>; /** The careful style. */ after: Spans<Outcome>; bold: Spans<Outcome>; /** Tuned on these spans, so only `unseen` tests it. */ rebound: Spans<Outcome>; /** The rebound style from May to November, on hourly candles no rule had been tuned on. */ unseen: Outcome; days: Day[]; /** January 2025 to May 2026. `near` is the variant with a +3% target. */ long: { rebound: Outcome; careful: number; bold: number; near: Outcome }; /** Result of that period without giving up bad trades for new signals. */ kept: number; /** The same without the rest after losses. */ unguarded: Spans<Outcome>; /** That with at most 6 positions. */ six: Spans<Outcome>; /** The same rules with sideways trades on. */ sideways: Spans<Outcome>; single: Record<keyof Rules, Spans<number>> };

/** How far the total could have moved by luck alone, from 4,000 random redraws of the same trades. The seed is fixed. */
export function luck(closed: Closed[]): [number, number] {
  let x = 7;
  const random = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const totals = Array.from({ length: 4_000 }, () => closed.reduce((a) => a + closed[Math.floor(random() * closed.length)].pnl, 0)).sort((a, b) => a - b);
  return [Math.round(totals[100]), Math.round(totals[3_899])];
}

/** Change of an account on each of its last UTC days, as a share of its value when the day began. Deposits and withdrawals do not count. */
export function ownDays(points: { t: number; value: number; net: number }[], keep = 14): { t: number; share: number }[] {
  const DAY = 86_400_000;
  const out: { t: number; share: number }[] = [];
  let open = points[0];
  for (let i = 0; i < points.length; i++) {
    const t = Math.floor(points[i].t / DAY) * DAY;
    if (points[i + 1] && Math.floor(points[i + 1].t / DAY) * DAY === t) continue;
    const close = points[i];
    const gain = close.value - close.net - (open.value - open.net);
    const base = Math.max(open.value, open.value + close.net - open.net);
    if (base > 0) out.push({ t, share: gain / base });
    open = close;
  }
  return out.slice(-keep);
}
