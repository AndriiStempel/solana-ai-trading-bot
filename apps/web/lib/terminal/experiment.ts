import type { Closed, Strategy } from "./engine";
import type { review } from "./review";
import type { Rules } from "./rules";

export type Outcome = { from: number; to: number; ret: number; hold: number; drawdown: number; trades: number; wins: number; costs: number; review: ReturnType<typeof review>; strategies: Record<Strategy, { trades: number; pnl: number }>; /** 95% range of the total when the same trades are drawn at random with repeats. */ luck: [number, number]; curve: { t: number; bot: number; hold: number }[] };
/** November was run last, after sideways trades were switched off because of the two December spans. */
export type Span = "november" | "december" | "week";
type Spans<T> = Record<Span, T>;
/** Result of scripts/experiment.ts, shown on the backtest page. */
export type Experiment = { made: number; pairs: number; before: Spans<Outcome>; /** The rules and limits the bot uses now. */ after: Spans<Outcome>; /** The same rules with at most 6 positions. */ six: Spans<Outcome>; /** The same rules with sideways trades on. */ sideways: Spans<Outcome>; single: Record<keyof Rules, Spans<number>> };

/** How far the total could have moved by luck alone, from 4,000 random redraws of the same trades. The seed is fixed. */
export function luck(closed: Closed[]): [number, number] {
  let x = 7;
  const random = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const totals = Array.from({ length: 4_000 }, () => closed.reduce((a) => a + closed[Math.floor(random() * closed.length)].pnl, 0)).sort((a, b) => a - b);
  return [Math.round(totals[100]), Math.round(totals[3_899])];
}
