import { NETWORK_FEE_USD } from "./fills";
import type { Features, ReasonCode } from "./signals";
import type { Block } from "./types";

/**
 * Paper account and trading rules. Pure functions: state in, state out. The browser replay, the
 * backtest and the live server all run this same code, so what the backtest shows is what trades.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Limits = {
  maxTradeUsd: number;
  maxPositions: number;
  maxDailyLossUsd: number;
  maxSlippagePct: number;
  minLiquidityUsd: number;
  maxHoldHours: number;
  /** Losing trades in a row that pause new entries. */
  lossStreak: number;
};
export const DEFAULT_LIMITS: Limits = { maxTradeUsd: 1_000, maxPositions: 6, maxDailyLossUsd: 300, maxSlippagePct: 0.6, minLiquidityUsd: 100_000, maxHoldHours: 24, lossStreak: 4 };
export const LIMIT_RANGE: Record<keyof Limits, [number, number]> = {
  maxTradeUsd: [10, 5_000], maxPositions: [1, 12], maxDailyLossUsd: [5, 5_000], maxSlippagePct: [0.1, 3], minLiquidityUsd: [20_000, 5_000_000], maxHoldHours: [1, 168], lossStreak: [2, 10],
};
export const validLimits = (l: Limits) => (Object.keys(LIMIT_RANGE) as (keyof Limits)[]).every((k) => Number.isFinite(l[k]) && l[k] >= LIMIT_RANGE[k][0] && l[k] <= LIMIT_RANGE[k][1]);

export const PAUSE_MS = 6 * HOUR;
/** A pair just closed is left alone for a while, so one choppy chart cannot eat the account. */
export const REENTRY_MS = 3 * HOUR;
export const MIN_CONFIDENCE = 0.55;
export const MIN_REWARD_RISK = 1.2;
export const STALE_MS = 120_000;

export type Proposal = {
  mint: string;
  action: "buy" | "sell" | "hold";
  entry: number;
  stop: number;
  take: number;
  sizeUsd: number;
  confidence: number;
  codes: ReasonCode[];
  /** Free text, only from Claude. */
  why?: string;
  invalidation?: string;
};
export type CheckId = "confidence" | "fresh" | "token" | "stop" | "reward" | "size" | "cash" | "slots" | "held" | "daily" | "slippage" | "liquidity" | "pause" | "reentry";
export type Check = { id: CheckId; ok: boolean };
export type Author = "rules" | "claude";
export type Decision = Omit<Proposal, "mint"> & { id: string; t: number; mint: string; sym: string; by: Author; score: number; rsi: number; checks: Check[]; outcome: "opened" | "closed" | "hold" | "blocked" };
export type ExitReason = "stop" | "take" | "trail" | "time" | "signal" | "liquidity" | "ai" | "manual" | "withdraw";
export type Position = { id: string; mint: string; sym: string; units: number; cost: number; entry: number; stop: number; take: number; risk: number; peak: number; openedAt: number; entryLiq: number; by: Author };
export type Closed = Position & { exit: number; proceeds: number; pnl: number; closedAt: number; reason: ExitReason };
export type Move = { id: string; t: number; kind: "deposit" | "withdraw"; sym: string; amount: number; usd: number };
export type Point = { t: number; value: number; net: number };
export type State = {
  version: 3;
  wallet: { USDC: number; SOL: number; tokens: Record<string, { sym: string; units: number }> };
  /** null until the first deposit opens the vault. */
  vault: { USDC: number; SOL: number } | null;
  positions: Position[];
  closed: Closed[];
  moves: Move[];
  decisions: Decision[];
  equity: Point[];
  net: number;
  limits: Limits;
  running: boolean;
  /** Last cycle that ran. A restart or a repeated timer cannot run the same cycle twice. */
  lastCycle: number;
  pausedUntil: number;
};

/** What the engine needs to know about a pair right now. */
export type Market = {
  now: number;
  solPrice: number;
  quote(mint: string): { sym: string; price: number; at: number; liq: number; block: Block | null; features: Features | null; impact(side: "buy" | "sell", usd: number): number } | null;
};

export const START = { USDC: 10_000, SOL: 20 };
export const emptyState = (): State => ({
  version: 3, wallet: { ...START, tokens: {} }, vault: null, positions: [], closed: [], moves: [], decisions: [], equity: [], net: 0, limits: DEFAULT_LIMITS, running: false, lastCycle: 0, pausedUntil: 0,
});

export class MoneyError extends Error {
  constructor(public code: "amount" | "wallet" | "vault" | "no_vault") {
    super(code);
  }
}

const cap = <T>(xs: T[], n: number) => (xs.length > n ? xs.slice(0, n) : xs);

export function equity(s: State, m: Market): number {
  if (!s.vault) return 0;
  return s.vault.USDC + s.vault.SOL * m.solPrice + s.positions.reduce((a, p) => a + p.units * (m.quote(p.mint)?.price ?? p.entry), 0);
}

export function mark(s: State, m: Market): State {
  return s.vault ? { ...s, equity: [...s.equity, { t: m.now, value: equity(s, m), net: s.net }].slice(-3000) } : s;
}

export function deposit(s: State, sym: "USDC" | "SOL", amount: number, m: Market): State {
  if (!(amount > 0) || !Number.isFinite(amount)) throw new MoneyError("amount");
  if (amount > s.wallet[sym] + 1e-9) throw new MoneyError("wallet");
  const usd = sym === "USDC" ? amount : amount * m.solPrice;
  const vault = s.vault ?? { USDC: 0, SOL: 0 };
  return mark(
    { ...s, wallet: { ...s.wallet, [sym]: s.wallet[sym] - amount }, vault: { ...vault, [sym]: vault[sym] + amount }, net: s.net + usd, moves: cap([{ id: `in-${m.now}-${s.moves.length}`, t: m.now, kind: "deposit", sym, amount, usd }, ...s.moves], 500) },
    m,
  );
}

/** Moves free funds back to the owner's wallet. Never blocked by the bot, a pause or a limit. */
export function withdraw(s: State, sym: "USDC" | "SOL", amount: number, m: Market): State {
  if (!s.vault) throw new MoneyError("no_vault");
  if (!(amount > 0) || !Number.isFinite(amount)) throw new MoneyError("amount");
  if (amount > s.vault[sym] + 1e-9) throw new MoneyError("vault");
  const usd = sym === "USDC" ? amount : amount * m.solPrice;
  return mark(
    { ...s, wallet: { ...s.wallet, [sym]: s.wallet[sym] + amount }, vault: { ...s.vault, [sym]: Math.max(0, s.vault[sym] - amount) }, net: s.net - usd, moves: cap([{ id: `out-${m.now}-${s.moves.length}`, t: m.now, kind: "withdraw", sym, amount, usd }, ...s.moves], 500) },
    m,
  );
}

/** Everything goes to the wallet, either sold to USDC first or as the tokens themselves. The bot stops. */
export function withdrawAll(s0: State, sellFirst: boolean, m: Market): State {
  if (!s0.vault) throw new MoneyError("no_vault");
  let s: State = { ...s0, running: false };
  if (sellFirst) s = closeAll(s, m, "withdraw");
  for (const p of s.positions) {
    const usd = p.units * (m.quote(p.mint)?.price ?? p.entry);
    const held = s.wallet.tokens[p.mint]?.units ?? 0;
    s = {
      ...s,
      wallet: { ...s.wallet, tokens: { ...s.wallet.tokens, [p.mint]: { sym: p.sym, units: held + p.units } } },
      net: s.net - usd,
      moves: cap([{ id: `out-${p.id}`, t: m.now, kind: "withdraw", sym: p.sym, amount: p.units, usd }, ...s.moves], 500),
    };
  }
  s = { ...s, positions: [] };
  for (const sym of ["USDC", "SOL"] as const) if (s.vault![sym] > 0) s = withdraw(s, sym, s.vault![sym], m);
  return mark(s, m);
}

export function closePosition(s: State, id: string, m: Market, reason: ExitReason): State {
  const p = s.positions.find((x) => x.id === id);
  if (!p || !s.vault) return s;
  const q = m.quote(p.mint);
  const price = q?.price ?? p.entry;
  const fill = price * (1 - Math.min(0.95, q?.impact("sell", p.units * price) ?? 0.01));
  const proceeds = Math.max(0, p.units * fill - NETWORK_FEE_USD);
  const done: Closed = { ...p, exit: fill, proceeds, pnl: proceeds - p.cost, closedAt: m.now, reason };
  const closed = cap([done, ...s.closed], 1000);
  const streak = closed.findIndex((c) => c.pnl > 0);
  const losses = streak < 0 ? closed.length : streak;
  const pause = done.pnl < 0 && losses > 0 && losses % s.limits.lossStreak === 0;
  return { ...s, vault: { ...s.vault, USDC: s.vault.USDC + proceeds }, positions: s.positions.filter((x) => x.id !== id), closed, pausedUntil: pause ? m.now + PAUSE_MS : s.pausedUntil };
}

export const closeAll = (s: State, m: Market, reason: ExitReason): State => mark(s.positions.reduce((a, p) => closePosition(a, p.id, m, reason), s), m);

export const dayPnl = (s: State, now: number) => s.closed.reduce((a, c) => (Math.floor(c.closedAt / DAY) === Math.floor(now / DAY) ? a + c.pnl : a), 0);

/** Exits. Plain code on every price update; the model has no say in whether a stop fires. */
export function manage(s0: State, m: Market): State {
  let s = s0;
  for (const p of s0.positions) {
    const q = m.quote(p.mint);
    if (!q || m.now - q.at > STALE_MS) continue;
    const peak = Math.max(p.peak, q.price);
    /* Once the trade is one risk unit ahead, the stop follows the peak at that distance. */
    const trailing = peak >= p.entry + p.risk;
    const stop = trailing ? Math.max(p.stop, peak - p.risk) : p.stop;
    const reason: ExitReason | null =
      q.price <= stop ? (stop > p.stop || p.stop > p.entry - p.risk + 1e-12 ? "trail" : "stop")
      : q.price >= p.take ? "take"
      : q.liq < p.entryLiq * 0.6 ? "liquidity"
      : m.now - p.openedAt >= s.limits.maxHoldHours * HOUR ? "time"
      : null;
    if (reason) s = closePosition(s, p.id, m, reason);
    else if (peak !== p.peak || stop !== p.stop) s = { ...s, positions: s.positions.map((x) => (x.id === p.id ? { ...x, peak, stop } : x)) };
  }
  return s.positions.length < s0.positions.length ? mark(s, m) : s;
}

export function check(s: State, p: Proposal, m: Market): Check[] {
  const q = m.quote(p.mint);
  const price = q?.price ?? 0;
  const risk = 1 - p.stop / price;
  const reward = p.take / price - 1;
  const last = s.closed.find((c) => c.mint === p.mint);
  const slip = q ? q.impact("buy", p.sizeUsd) : 1;
  return [
    { id: "confidence", ok: p.confidence >= MIN_CONFIDENCE },
    { id: "fresh", ok: !!q && m.now - q.at <= STALE_MS },
    { id: "token", ok: !!q && q.block === null },
    { id: "liquidity", ok: !!q && q.liq >= s.limits.minLiquidityUsd },
    { id: "stop", ok: risk >= 0.005 && risk <= 0.15 },
    { id: "reward", ok: reward / risk >= MIN_REWARD_RISK },
    { id: "slippage", ok: slip * 100 <= s.limits.maxSlippagePct },
    { id: "size", ok: p.sizeUsd > 0 && p.sizeUsd <= s.limits.maxTradeUsd },
    { id: "cash", ok: !!s.vault && p.sizeUsd + NETWORK_FEE_USD <= s.vault.USDC },
    { id: "slots", ok: s.positions.length < s.limits.maxPositions },
    { id: "held", ok: !s.positions.some((x) => x.mint === p.mint) },
    { id: "daily", ok: dayPnl(s, m.now) > -s.limits.maxDailyLossUsd },
    { id: "pause", ok: m.now >= s.pausedUntil },
    { id: "reentry", ok: !last || m.now - last.closedAt >= REENTRY_MS },
  ];
}

/** One analysis cycle: signal exits, then the proposals through the risk checks, one by one. */
export function runCycle(s0: State, cycle: number, by: Author, proposals: Proposal[], m: Market): State {
  if (!s0.running || !s0.vault || cycle <= s0.lastCycle) return s0;
  let s: State = { ...s0, lastCycle: cycle };
  for (const p of s.positions) {
    const f = m.quote(p.mint)?.features;
    if (f && f.score < 34) s = closePosition(s, p.id, m, "signal");
  }
  proposals.forEach((p, i) => {
    const q = m.quote(p.mint);
    const base = { ...p, id: `${cycle}-${i}`, t: m.now, sym: q?.sym ?? "?", by, score: q?.features?.score ?? 0, rsi: Math.round(q?.features?.rsi ?? 50) };
    const log = (checks: Check[], outcome: Decision["outcome"]) => (s = { ...s, decisions: cap([{ ...base, checks, outcome }, ...s.decisions], 300) });
    const held = s.positions.find((x) => x.mint === p.mint);
    if (p.action === "sell" && held) {
      s = closePosition(s, held.id, m, "ai");
      return log([], "closed");
    }
    if (p.action !== "buy") return log([], "hold");
    const checks = check(s, p, m);
    if (checks.some((c) => !c.ok)) return log(checks, "blocked");
    const fill = q!.price * (1 + q!.impact("buy", p.sizeUsd));
    const pos: Position = {
      id: `${p.mint}-${cycle}`, mint: p.mint, sym: q!.sym, units: p.sizeUsd / fill, cost: p.sizeUsd + NETWORK_FEE_USD, entry: fill, stop: p.stop, take: p.take, risk: fill - p.stop, peak: q!.price, openedAt: m.now, entryLiq: q!.liq, by,
    };
    s = { ...s, vault: { ...s.vault!, USDC: s.vault!.USDC - pos.cost }, positions: [pos, ...s.positions] };
    log(checks, "opened");
  });
  return mark(s, m);
}
