/**
 * Rules added after the first week of results. Each can be switched off by itself, so a backtest can
 * show what one change does while everything else stays the same. Trading always uses RULES.
 */
export type Rules = {
  /** Trade size comes from the loss allowed at the stop, for one trade and for all open ones together. */
  sizing: boolean;
  /** The target must be worth several times the cost of getting in and out. */
  edge: boolean;
  /** Tell a trend from a sideways market first, then use the strategy made for it. */
  regime: boolean;
  /** Tokens of one kind fall together, so their number is limited. */
  groups: boolean;
  /** A cap on trades per day. */
  pace: boolean;
  /** Rest after a deep fall of the account, and for a pair that keeps losing. The ideas come from Freqtrade's protections; the code is our own. */
  guards: boolean;
  /** Leaves a rebound trade that is `loss` below its entry after `hours`. */
  cut?: { hours: number; loss: number };
  /** Gives the place of the worst rebound trade, if it is at least `loss` down after `hours`, to a new signal that finds no room. */
  swap?: { hours: number; loss: number };
  /** Lets a rebound trade aim closer than its stop. Only for the win rate study in checks/winrate-plan.md. */
  near?: boolean;
  /** Adds the mirror of the rebound rule: short a liquid coin after an equally sharp rise. Off by default.
   *  The live bot and the published long backtest never set it, so their results are unchanged. */
  shorts?: boolean;
};
export const RULES: Rules = { sizing: true, edge: true, regime: true, groups: true, pace: true, guards: true, swap: { hours: 3, loss: 0.04 } };
export const OLD_RULES: Rules = { sizing: false, edge: false, regime: false, groups: false, pace: false, guards: false };

/* Fixed on 28 December 2026, before the rules were run on any data. */
/** Target distance against the round-trip cost. */
export const MIN_EDGE = 4;
/** Share of the path that went one way over the last 8 hours. Above it the market is trending. */
export const TREND_EFFICIENCY = 0.3;
/** Standard deviations below the average, and RSI, at which a sideways market counts as cheap. */
export const RANGE_ENTRY = { deviations: 2, rsi: 35 };
/** No new trades while the result is this share of the account below its best point of the last `hours`. */
export const DRAWDOWN = { share: 0.04, hours: 48 };
/** After this many closed trades that lost money together within `days`, a pair rests for `restHours`. */
export const LOSER = { trades: 2, days: 3, restHours: 24 };
/**
 * Buys a liquid coin after a 4-hour fall of this many usual deviations and sells a day later or at the stop.
 * Written down in checks/dip-plan.md before it was run on May to November, where it ended about level.
 */
export const REBOUND = { drop: 3, stop: 0.1, take: 0.3, maxCostPct: 0.4 };
/** The mirror short rule (added 30 Dec 2026) uses the same drop/stop/take distances as REBOUND, read as a rise.
 *  A short also pays to borrow the coin: a flat 0.02% of the position per hour it is held (~0.48% a day),
 *  a conservative, fixed figure chosen before the run and not tuned. */
export const SHORT_BORROW_PER_HOUR = 0.0002;
