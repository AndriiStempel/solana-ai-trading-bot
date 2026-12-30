import type { CheckId, ExitReason, Limits } from "./engine";
import type { Features } from "./signals";
import type { Pair } from "./types";

/**
 * The scanner style: looks at one coin after another without a pause and trades with the size, target and stop
 * the person has set. Thresholds were written down before the first run and have not been tuned.
 */
export const SCAN = {
  /** Last hour's volume against the usual hour. */
  volume: 0.8,
  score: 60,
  rsi: 72,
  /** Coins in one round. */
  list: 24,
};
export const SCAN_STEPS = ["volume", "trend", "momentum"] as const;
export type SignalStep = (typeof SCAN_STEPS)[number];

/** One check on the figures of a closed candle, with the number it was decided on. */
export function signalStep(step: SignalStep, f: Features): { ok: boolean; value: number; why?: "fading" | "hot" } {
  if (step === "volume") return { ok: f.volume >= SCAN.volume, value: f.volume };
  if (step === "trend") return { ok: f.regime !== "down" && f.score >= SCAN.score, value: f.score };
  const why = f.momentum <= 0 ? "fading" : f.rsi >= SCAN.rsi ? "hot" : undefined;
  return { ok: !why, value: f.rsi, ...(why && { why }) };
}
export const signals = (f: Features) => SCAN_STEPS.every((s) => signalStep(s, f).ok);

/** Best known coins first, SOL at the head. By address, since anyone can copy a symbol. */
const CORE = [
  "So11111111111111111111111111111111111111112", // SOL
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
];
/** The coins of a round: the core ones, then the most traded. Coins the bot may not trade and tokenised stocks are left out. */
export function watchlist(pairs: Pair[]): Pair[] {
  const place = (p: Pair) => { const i = CORE.indexOf(p.mint); return i < 0 ? CORE.length : i; };
  return pairs.filter((p) => !p.block && p.kind !== "stock").sort((a, b) => place(a) - place(b) || b.vol24h - a.vol24h).slice(0, SCAN.list);
}

/** What the scanner has really done, one line for each check. Nothing is written without a check behind it. */
export type ScanLine = { id: number; t: number; mint: string; sym: string } & (
  | { step: "price"; ok: boolean; value: number }
  | { step: SignalStep; ok: boolean; value: number; why?: "fading" | "hot" }
  /** Price impact of the planned trade, as a share. */
  | { step: "cost"; ok: boolean; value: number }
  /** Already in the portfolio: result so far, as a share. */
  | { step: "held"; ok: true; value: number }
  | { step: "opened"; ok: true; value: number }
  | { step: "blocked"; ok: false; why: CheckId[] }
  | { step: "closed"; ok: boolean; value: number; reason: ExitReason }
);

/** Size of a trade: a share of the account, inside the cash there is. */
export function scanSize({ positionPct, maxTradeUsd }: Pick<Limits, "positionPct" | "maxTradeUsd">, equity: number, cash: number): number {
  const want = Math.min((equity * positionPct) / 100, maxTradeUsd);
  /* Fees and small losses must not leave the last of the planned trades just short of money. */
  return Math.max(0, Math.floor(want > cash && want * 0.97 <= cash ? cash : want));
}
