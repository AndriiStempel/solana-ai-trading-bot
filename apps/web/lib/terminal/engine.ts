import { NETWORK_FEE_USD } from "./fills";
import { DRAWDOWN, LOSER, MIN_EDGE, RULES, SHORT_BORROW_PER_HOUR, type Rules } from "./rules";
import { scanSize } from "./scan";
import type { Features, ReasonCode, Regime } from "./signals";
import type { Block, Candle, Kind } from "./types";

/**
 * Paper account and trading rules. Pure functions: state in, state out. The browser replay, the
 * backtest and the live server all run this same code, so what the backtest shows is what trades.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * rebound: buys liquid coins after a sharp fall and sells a day later.
 * scan: goes from coin to coin without a pause and trades with the size, target and stop the person has set.
 * careful: follows strong trends. bold: the same on weaker signals and also while SOL falls, without the rest after losses.
 */
export type Style = "scan" | "rebound" | "careful" | "bold";
export type Limits = {
  maxTradeUsd: number;
  maxPositions: number;
  maxDailyLossUsd: number;
  maxSlippagePct: number;
  minLiquidityUsd: number;
  maxHoldHours: number;
  /** Losing trades in a row that pause new entries. */
  lossStreak: number;
  /** Share of the account one trade may lose at its stop, in percent, costs included. */
  riskPct: number;
  /** The same for all open trades together. */
  maxOpenRiskPct: number;
  /** Open positions of one kind, such as memecoins. */
  maxPerKind: number;
  maxTradesPerDay: number;
  /** Scanner style only: share of the account in one trade, distance to the target and to the stop, all in percent. */
  positionPct: number;
  takePct: number;
  stopPct: number;
  /** Also buy the lower edge of a sideways market. Off by default: these trades lost money in every test, though the total was not always better without them. */
  sideways: boolean;
  style: Style;
};
export type NumericLimit = Exclude<keyof Limits, "sideways" | "style">;
/** The limits every test up to 28 December 2026 ran with. */
export const SIX_LIMITS: Limits = { maxTradeUsd: 1_000, maxPositions: 6, maxDailyLossUsd: 300, maxSlippagePct: 0.6, minLiquidityUsd: 100_000, maxHoldHours: 24, lossStreak: 4, riskPct: 1, maxOpenRiskPct: 5, maxPerKind: 3, maxTradesPerDay: 8, positionPct: 10, takePct: 4, stopPct: 2, sideways: false, style: "careful" };
/** Three times the positions at about a third of the risk each, so the total that can be lost at the stops stays 5%. */
export const DEFAULT_LIMITS: Limits = { ...SIX_LIMITS, maxPositions: 18, riskPct: 0.3, maxPerKind: 9, maxTradesPerDay: 24, lossStreak: 10 };
export const BOLD_LIMITS: Limits = { ...DEFAULT_LIMITS, style: "bold", maxTradesPerDay: 48 };
/** What a new account starts with. Few trades of about a tenth of the account each; the total risk stays 5%. */
export const REBOUND_LIMITS: Limits = { ...DEFAULT_LIMITS, style: "rebound", maxPositions: 5, maxPerKind: 5, riskPct: 1 };
/** Few limits besides the ones the person sets: size, target, stop and the number of positions. */
export const SCAN_LIMITS: Limits = { ...DEFAULT_LIMITS, style: "scan", maxPositions: 6, maxPerKind: 6, maxTradeUsd: 100_000, maxTradesPerDay: 100 };
export const PRESET: Record<Style, Limits> = { scan: SCAN_LIMITS, rebound: REBOUND_LIMITS, careful: DEFAULT_LIMITS, bold: BOLD_LIMITS };
/** Switches the style. Limits the person has set themselves stay; the others follow the style. */
export function styled(l: Limits, style: Style): Limits {
  const [from, to] = [PRESET[l.style], PRESET[style]];
  const own = Object.fromEntries((Object.keys(LIMIT_RANGE) as NumericLimit[]).map((k) => [k, l[k] === from[k] ? to[k] : l[k]]));
  return { ...l, ...own, style };
}
export const LIMIT_RANGE: Record<NumericLimit, [number, number]> = {
  maxTradeUsd: [10, 100_000], maxPositions: [1, 30], maxDailyLossUsd: [5, 10_000], maxSlippagePct: [0.1, 3], minLiquidityUsd: [20_000, 5_000_000], maxHoldHours: [1, 168], lossStreak: [2, 10], riskPct: [0.1, 3], maxOpenRiskPct: [0.5, 5], maxPerKind: [1, 30], maxTradesPerDay: [1, 200], positionPct: [1, 100], takePct: [0.5, 500], stopPct: [0.5, 50],
};
export const validLimits = (l: Limits) => typeof l.sideways === "boolean" && l.style in PRESET && (Object.keys(LIMIT_RANGE) as NumericLimit[]).every((k) => Number.isFinite(l[k]) && l[k] >= LIMIT_RANGE[k][0] && l[k] <= LIMIT_RANGE[k][1]);

export const PAUSE_MS = 6 * HOUR;
/** A pair just closed is left alone for a while, so one choppy chart cannot eat the account. */
export const REENTRY_MS = 3 * HOUR;
/** The same for the scanner, which trades on shorter moves. */
export const COOLDOWN_MS = HOUR / 4;
export const MIN_CONFIDENCE = 0.55;
export const MIN_REWARD_RISK = 1.2;
export const STALE_MS = 120_000;

export type Strategy = "trend" | "range" | "rebound" | "scan";
/** Facts that argue against a purchase. */
export type RiskCode = "falling" | "late" | "quiet" | "ceiling" | "costly" | "shallow" | "overrun" | "herd" | "ordinary";

export type Proposal = {
  mint: string;
  action: "buy" | "sell" | "hold" | "short";
  /** "short" opens a short; absent or "long" is the normal spot buy. */
  side?: "long" | "short";
  strategy: Strategy;
  entry: number;
  stop: number;
  take: number;
  sizeUsd: number;
  confidence: number;
  codes: ReasonCode[];
  against: RiskCode[];
  /** Free text, only from Claude. */
  why?: string;
  whyNot?: string;
  invalidation?: string;
};
export type CheckId = "confidence" | "fresh" | "token" | "stop" | "reward" | "size" | "cash" | "slots" | "held" | "daily" | "slippage" | "liquidity" | "pause" | "reentry" | "openrisk" | "edge" | "regime" | "kind" | "pace" | "drawdown" | "loser" | "cover" | "cooldown";
export type Check = { id: CheckId; ok: boolean };
export type Author = "rules" | "claude" | "grok";
export type Decision = Omit<Proposal, "mint"> & { id: string; t: number; mint: string; sym: string; by: Author; score: number; rsi: number; checks: Check[]; /** Loss at the stop, costs included. */ worstUsd: number; outcome: "opened" | "closed" | "hold" | "blocked" };
export type ExitReason = "stop" | "take" | "trail" | "time" | "cut" | "swap" | "signal" | "liquidity" | "ai" | "manual" | "withdraw";
export type Position = { id: string; mint: string; sym: string; units: number; cost: number; entry: number; stop: number; take: number; risk: number; peak: number; openedAt: number; entryLiq: number; by: Author; strategy: Strategy; kind: Kind; /** Price on screen when the trade was decided; entry is what the fill cost. */ quoted: number; sol: number; /** A short profits when the price falls; absent means a normal long. The live bot never opens shorts. */ side?: "long" | "short" };
/** A short profits as the price falls, so its stop sits above entry, its target below, and it pays to borrow the coin. */
export const isShort = (p: { side?: "long" | "short" }) => p.side === "short";
/** What an open position is worth now: units × price for a long; margin plus the fall since entry for a short. */
const positionValue = (p: Position, price: number) => (isShort(p) ? p.cost + p.units * (p.entry - price) : p.units * price);
export type Closed = Position & { exit: number; proceeds: number; pnl: number; closedAt: number; reason: ExitReason; exitQuoted: number; solExit: number; /** Highest price in the hours after the exit. */ highAfter: number };
export type Move = { id: string; t: number; kind: "deposit" | "withdraw"; sym: string; amount: number; usd: number };
export type Point = { t: number; value: number; net: number };
/** Count and sum of all trades ever closed. The list of closed trades is cut at some length, this is not. */
export type Tally = { won: number; lost: number; gain: number; loss: number };
export type State = {
  version: 4;
  wallet: { USDC: number; SOL: number; tokens: Record<string, { sym: string; units: number }> };
  /** null until the first deposit opens the vault. */
  vault: { USDC: number; SOL: number } | null;
  positions: Position[];
  closed: Closed[];
  tally: Tally;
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
export type Quote = NonNullable<ReturnType<Market["quote"]>>;
export type Market = {
  now: number;
  solPrice: number;
  /** Trend of SOL, which most pairs follow. */
  regime: Regime | null;
  quote(mint: string): { sym: string; price: number; at: number; liq: number; block: Block | null; kind: Kind; features: Features | null; impact(side: "buy" | "sell", usd: number): number } | null;
};

export const START = { USDC: 10_000, SOL: 20 };
export const emptyState = (): State => ({
  version: 4, wallet: { ...START, tokens: {} }, vault: null, positions: [], closed: [], tally: { won: 0, lost: 0, gain: 0, loss: 0 }, moves: [], decisions: [], equity: [], net: 0, limits: DEFAULT_LIMITS, running: false, lastCycle: 0, pausedUntil: 0,
});

const count = (t: Tally, pnl: number): Tally => (pnl > 0 ? { ...t, won: t.won + 1, gain: t.gain + pnl } : { ...t, lost: t.lost + 1, loss: t.loss + pnl });

/** Reads a saved account. Version 3 lacked the newer limits and the figures used to review trades. */
export function restore(raw: unknown): State | null {
  const s = raw as State & { version: number };
  /* For a few hours the style was a switch called bold. */
  const { bold, ...limits } = (s?.limits ?? {}) as Partial<Limits> & { bold?: boolean };
  const full: Limits = { ...DEFAULT_LIMITS, style: bold ? "bold" : "careful", ...limits };
  if (s?.version !== 4 && s?.version !== 3) return null;
  const tally = s.tally ?? s.closed.reduce((a, c) => count(a, c.pnl), emptyState().tally);
  if (s.version === 4) return { ...s, tally, limits: full };
  const more = <P extends Position>(p: P): P => ({ ...p, strategy: "trend", kind: "other", quoted: p.entry, sol: 0 });
  return {
    ...s, version: 4, tally, limits: full, positions: s.positions.map(more), closed: s.closed.map((c) => ({ ...more(c), exitQuoted: c.exit, solExit: 0, highAfter: c.exit })),
    decisions: s.decisions.map((d) => ({ ...d, strategy: "trend" as const, against: [], worstUsd: 0 })),
  };
}

export class MoneyError extends Error {
  constructor(public code: "amount" | "wallet" | "vault" | "no_vault" | "price") {
    super(code);
  }
}

const capped = (points: Point[], now: number) => (points.length > 3_000 ? thin(points, now).slice(-6_000) : points);
const cap = <T>(xs: T[], n: number) => (xs.length > n ? xs.slice(0, n) : xs);

export function equity(s: State, m: Market): number {
  if (!s.vault) return 0;
  return s.vault.USDC + s.vault.SOL * m.solPrice + s.positions.reduce((a, p) => a + positionValue(p, m.quote(p.mint)?.price ?? p.entry), 0);
}

/** Every point of the last two days, then one an hour. The first point stays, as it marks the start. */
export function thin(points: Point[], now: number): Point[] {
  let last = -Infinity;
  return points.filter((p, i) => {
    if (i && now - p.t > 2 * DAY && p.t - last < HOUR) return false;
    last = p.t;
    return true;
  });
}
export function mark(s: State, m: Market): State {
  return s.vault ? { ...s, equity: capped([...s.equity, { t: m.now, value: equity(s, m), net: s.net }], m.now) } : s;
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
  /* Nobody knows what the coin is worth now, so there is no honest price to sell at. */
  if (!q) return s;
  const { price } = q;
  let fill: number, proceeds: number;
  if (isShort(p)) {
    /* Cover: buy the coin back at the ask, pay the borrow for the hours held. */
    fill = price * (1 + Math.min(0.95, q.impact("buy", p.units * price)));
    const hours = Math.max(0, (m.now - p.openedAt) / 3_600_000);
    const borrow = p.units * p.entry * SHORT_BORROW_PER_HOUR * hours;
    proceeds = Math.max(0, p.cost + p.units * (p.entry - fill) - NETWORK_FEE_USD - borrow);
  } else {
    fill = price * (1 - Math.min(0.95, q.impact("sell", p.units * price)));
    proceeds = Math.max(0, p.units * fill - NETWORK_FEE_USD);
  }
  const done: Closed = { ...p, exit: fill, proceeds, pnl: proceeds - p.cost, closedAt: m.now, reason, exitQuoted: price, solExit: m.solPrice, highAfter: price };
  const closed = cap([done, ...s.closed], 1000);
  const streak = closed.findIndex((c) => c.pnl > 0);
  const losses = streak < 0 ? closed.length : streak;
  const pause = done.pnl < 0 && losses > 0 && losses % s.limits.lossStreak === 0;
  return { ...s, vault: { ...s.vault, USDC: s.vault.USDC + proceeds }, positions: s.positions.filter((x) => x.id !== id), closed, tally: count(s.tally, done.pnl), pausedUntil: pause ? m.now + PAUSE_MS : s.pausedUntil };
}

export const closeAll = (s: State, m: Market, reason: ExitReason): State => mark(s.positions.reduce((a, p) => closePosition(a, p.id, m, reason), s), m);

export const dayPnl = (s: State, now: number) => s.closed.reduce((a, c) => (Math.floor(c.closedAt / DAY) === Math.floor(now / DAY) ? a + c.pnl : a), 0);

/** How long a closed trade is followed, to see whether the exit came too early. */
const FOLLOW_MS = 4 * HOUR;
function watchClosed(s: State, m: Market): State {
  let changed = false;
  const closed = s.closed.map((c, i) => {
    if (i > 40 || m.now - c.closedAt > FOLLOW_MS) return c;
    const q = m.quote(c.mint);
    if (!q || m.now - q.at > STALE_MS || q.price <= c.highAfter) return c;
    changed = true;
    return { ...c, highAfter: q.price };
  });
  return changed ? { ...s, closed } : s;
}

/** Money lost if every stop fired now at its price. A stop above the entry risks nothing. */
export const openRisk = (s: State) => s.positions.reduce((a, p) => a + Math.max(0, isShort(p) ? p.units * (p.stop - p.entry) : p.cost - p.units * p.stop), 0);

/** Cost of buying and selling again, as a share of the trade. */
const roundTrip = (q: Quote, usd: number) => q.impact("buy", usd) + q.impact("sell", usd) + (2 * NETWORK_FEE_USD) / Math.max(usd, 1);

/** Loss at the stop, with the costs of both trades. */
function worst(p: Proposal, q: Quote): number {
  const move = isShort(p) ? Math.max(0, p.stop / q.price - 1) : Math.max(0, 1 - p.stop / q.price);
  return p.sizeUsd * (move + roundTrip(q, p.sizeUsd));
}

/** What the trade is meant to cost: a set share of the account for the scanner, otherwise the largest whose loss at the stop stays inside the allowed share of the account. */
function sized(s: State, p: Proposal, q: Quote, value: number): number {
  if (p.strategy === "scan") return scanSize(s.limits, value, (s.vault?.USDC ?? 0) - NETWORK_FEE_USD);
  const room = Math.min((value * s.limits.riskPct) / 100, (value * s.limits.maxOpenRiskPct) / 100 - openRisk(s));
  let usd = Math.min(p.sizeUsd, s.limits.maxTradeUsd);
  /* Impact grows with size, so the size settles in a few rounds. */
  for (let i = 0; i < 4 && usd > 0; i++) usd = Math.min(usd, room / Math.max(1e-6, worst({ ...p, sizeUsd: usd }, q) / usd));
  return Math.max(0, Math.floor(usd));
}

/** The trade has had its time and is still this far under water. */
const failing = (p: Position, price: number, now: number, r: { hours: number; loss: number }) => p.strategy === "rebound" && now - p.openedAt >= r.hours * HOUR && (isShort(p) ? price >= p.entry * (1 + r.loss) : price <= p.entry * (1 - r.loss));

/** Exits. Plain code on every price update; the model has no say in whether a stop fires. */
export function manage(s0: State, m: Market, rules: Rules = RULES): State {
  let s = watchClosed(s0, m);
  for (const p of s0.positions) {
    const q = m.quote(p.mint);
    if (!q || m.now - q.at > STALE_MS) continue;
    const sh = isShort(p);
    /* `peak` holds the best price seen so far: the highest for a long, the lowest for a short. */
    const peak = sh ? Math.min(p.peak, q.price) : Math.max(p.peak, q.price);
    /* The scanner's target and stop are the person's own and stay where they were set. */
    /* Once the trade is one risk unit ahead, the stop follows that best price at the risk distance. */
    const trailing = p.strategy !== "rebound" && p.strategy !== "scan" && (sh ? peak <= p.entry - p.risk : peak >= p.entry + p.risk);
    const stop = trailing ? (sh ? Math.min(p.stop, peak + p.risk) : Math.max(p.stop, peak - p.risk)) : p.stop;
    const hitStop = sh ? q.price >= stop : q.price <= stop;
    const movedStop = sh ? stop < p.stop || p.stop < p.entry + p.risk - 1e-12 : stop > p.stop || p.stop > p.entry - p.risk + 1e-12;
    const hitTake = sh ? q.price <= p.take : q.price >= p.take;
    const reason: ExitReason | null =
      hitStop ? (movedStop ? "trail" : "stop")
      : hitTake ? "take"
      : q.liq < p.entryLiq * 0.6 ? "liquidity"
      : rules.cut && failing(p, q.price, m.now, rules.cut) ? "cut"
      : m.now - p.openedAt >= s.limits.maxHoldHours * HOUR ? "time"
      : null;
    if (reason) s = closePosition(s, p.id, m, reason);
    else if (peak !== p.peak || stop !== p.stop) s = { ...s, positions: s.positions.map((x) => (x.id === p.id ? { ...x, peak, stop } : x)) };
  }
  return s.positions.length < s0.positions.length ? mark(s, m) : s;
}

/** How far the result is below its best point of the last two days, as a share of the account. Deposits and withdrawals do not count. */
export function drawdown(s: State, m: Market): number {
  const value = equity(s, m);
  const best = s.equity.reduce((a, p) => (m.now - p.t <= DRAWDOWN.hours * HOUR ? Math.max(a, p.value - p.net) : a), value - s.net);
  const fall = best - (value - s.net);
  return fall > 0 ? fall / Math.max(value + fall, 1) : 0;
}
/** The pair has lost money over its recent trades and is still resting. */
function resting(s: State, mint: string, now: number): boolean {
  const recent = s.closed.filter((c) => c.mint === mint && now - c.closedAt <= LOSER.days * DAY);
  return recent.length >= LOSER.trades && recent.reduce((a, c) => a + c.pnl, 0) < 0 && now - recent[0].closedAt < LOSER.restHours * HOUR;
}

const today = (t: number, now: number) => Math.floor(t / DAY) === Math.floor(now / DAY);

export function check(s: State, p: Proposal, m: Market, rules: Rules = RULES): Check[] {
  const q = m.quote(p.mint);
  const price = q?.price ?? 0;
  const risk = isShort(p) ? p.stop / price - 1 : 1 - p.stop / price;
  const reward = isShort(p) ? 1 - p.take / price : p.take / price - 1;
  const last = s.closed.find((c) => c.mint === p.mint);
  const slip = q ? q.impact(isShort(p) ? "sell" : "buy", p.sizeUsd) : 1;
  if (p.strategy === "scan") {
    /* Distance and size are the person's choice, so only what makes the trade impossible or pointless is checked. */
    return [
      { id: "fresh", ok: !!q && m.now - q.at <= STALE_MS },
      { id: "token", ok: !!q && q.block === null },
      { id: "liquidity", ok: !!q && q.liq >= s.limits.minLiquidityUsd },
      { id: "slippage", ok: slip * 100 <= s.limits.maxSlippagePct },
      { id: "cover", ok: !!q && p.stop < price && reward > roundTrip(q, p.sizeUsd) },
      { id: "size", ok: p.sizeUsd >= 1 && p.sizeUsd <= s.limits.maxTradeUsd },
      { id: "cash", ok: !!s.vault && p.sizeUsd + NETWORK_FEE_USD <= s.vault.USDC + 1e-9 },
      { id: "slots", ok: s.positions.length < s.limits.maxPositions },
      { id: "held", ok: !s.positions.some((x) => x.mint === p.mint) },
      { id: "kind", ok: s.positions.filter((x) => x.kind === q?.kind).length < s.limits.maxPerKind },
      { id: "daily", ok: dayPnl(s, m.now) > -s.limits.maxDailyLossUsd },
      { id: "pause", ok: m.now >= s.pausedUntil },
      { id: "cooldown", ok: !last || m.now - last.closedAt >= COOLDOWN_MS },
      { id: "pace", ok: [...s.positions, ...s.closed].filter((x) => today(x.openedAt, m.now)).length < s.limits.maxTradesPerDay },
    ];
  }
  return [
    { id: "confidence", ok: p.confidence >= MIN_CONFIDENCE },
    { id: "fresh", ok: !!q && m.now - q.at <= STALE_MS },
    { id: "token", ok: !!q && q.block === null },
    { id: "liquidity", ok: !!q && q.liq >= s.limits.minLiquidityUsd },
    { id: "stop", ok: risk >= 0.005 && risk <= 0.15 },
    { id: "reward", ok: (!!rules.near && p.strategy === "rebound" && reward > 0) || reward / risk >= MIN_REWARD_RISK },
    { id: "slippage", ok: slip * 100 <= s.limits.maxSlippagePct },
    { id: "size", ok: p.sizeUsd > 0 && p.sizeUsd <= s.limits.maxTradeUsd },
    { id: "cash", ok: !!s.vault && p.sizeUsd + NETWORK_FEE_USD <= s.vault.USDC },
    { id: "slots", ok: s.positions.length < s.limits.maxPositions },
    { id: "held", ok: !s.positions.some((x) => x.mint === p.mint) },
    { id: "daily", ok: dayPnl(s, m.now) > -s.limits.maxDailyLossUsd },
    { id: "pause", ok: m.now >= s.pausedUntil },
    { id: "reentry", ok: !last || m.now - last.closedAt >= REENTRY_MS },
    ...(rules.sizing ? [{ id: "openrisk" as const, ok: !!q && openRisk(s) + worst(p, q) <= (equity(s, m) * s.limits.maxOpenRiskPct) / 100 + 1 }] : []),
    ...(rules.edge ? [{ id: "edge" as const, ok: !!q && reward >= MIN_EDGE * roundTrip(q, p.sizeUsd) }] : []),
    ...(rules.regime ? [{ id: "regime" as const, ok: p.strategy === "rebound" ? s.limits.style === "rebound" : s.limits.style === "bold" && p.strategy === "trend" ? !!q?.features && q.features.regime !== "down" : (p.strategy === "trend" ? q?.features?.regime === "up" : s.limits.sideways && q?.features?.regime === "range") && m.regime !== "down" }] : []),
    ...(rules.groups ? [{ id: "kind" as const, ok: s.positions.filter((x) => x.kind === q?.kind).length < s.limits.maxPerKind }] : []),
    ...(rules.pace ? [{ id: "pace" as const, ok: [...s.positions, ...s.closed].filter((x) => today(x.openedAt, m.now)).length < s.limits.maxTradesPerDay }] : []),
    ...(rules.guards && s.limits.style !== "bold" && p.strategy !== "rebound" ? [{ id: "drawdown" as const, ok: drawdown(s, m) < DRAWDOWN.share }, { id: "loser" as const, ok: !resting(s, p.mint, m.now) }] : []),
  ];
}

/** One analysis cycle: signal exits, then the proposals through the risk checks, one by one. */
export function runCycle(s0: State, cycle: number, by: Author, proposals: Proposal[], m: Market, rules: Rules = RULES): State {
  if (!s0.running || !s0.vault || cycle <= s0.lastCycle) return s0;
  let s: State = { ...s0, lastCycle: cycle };
  for (const p of s.positions) {
    const f = m.quote(p.mint)?.features;
    /* A sideways trade is bought low on purpose, so only a turn into a falling trend breaks its idea. */
    /* A rebound is bought in the fall, so a weak trend says nothing against it. */
    if (f && p.strategy !== "rebound" && p.strategy !== "scan" && (p.strategy === "range" ? f.regime === "down" : f.score < 34)) s = closePosition(s, p.id, m, "signal");
  }
  proposals.forEach((raw, i) => {
    const q = m.quote(raw.mint);
    const opens = raw.action === "buy" || raw.action === "short";
    let p = rules.sizing && q && opens ? { ...raw, sizeUsd: sized(s, raw, q, equity(s, m)) } : raw;
    let base = { ...p, id: `${cycle}-${i}`, t: m.now, sym: q?.sym ?? "?", by, score: q?.features?.score ?? 0, rsi: Math.round(q?.features?.rsi ?? 50), worstUsd: q && opens ? worst(p, q) : 0 };
    const log = (checks: Check[], outcome: Decision["outcome"]) => (s = { ...s, decisions: cap([{ ...base, checks, outcome }, ...s.decisions], 300) });
    const held = s.positions.find((x) => x.mint === p.mint);
    if (p.action === "sell" && held) {
      s = closePosition(s, held.id, m, "ai");
      return log([], "closed");
    }
    if (p.action !== "buy" && p.action !== "short") return log([], "hold");
    let checks = check(s, p, m, rules);
    const blocked = checks.filter((c) => !c.ok).map((c) => c.id);
    if (rules.swap && p.action === "buy" && p.strategy === "rebound" && blocked.length && blocked.every((id) => id === "slots" || id === "kind" || id === "openrisk" || id === "cash" || id === "size")) {
      const { swap } = rules;
      const down = (x: Position) => m.quote(x.mint)!.price / x.entry;
      const [worstNow] = s.positions.filter((x) => { const now = m.quote(x.mint); return !!now && m.now - now.at <= STALE_MS && failing(x, now.price, m.now, swap); }).sort((a, b) => down(a) - down(b));
      if (worstNow) {
        const freed = closePosition(s, worstNow.id, m, "swap");
        const again = { ...raw, sizeUsd: rules.sizing ? sized(freed, raw, q!, equity(freed, m)) : raw.sizeUsd };
        const next = check(freed, again, m, rules);
        /* The old trade is given up only if the new one really goes through. */
        if (next.every((c) => c.ok)) {
          s = freed;
          p = again;
          checks = next;
          base = { ...base, ...again, worstUsd: worst(again, q!) };
        }
      }
    }
    if (checks.some((c) => !c.ok)) return log(checks, "blocked");
    const sh = p.action === "short";
    /* A long buys at the ask; a short sells at the bid to open. Both post `cost` from USDC (a short posts it as margin). */
    const fill = sh ? q!.price * (1 - q!.impact("sell", p.sizeUsd)) : q!.price * (1 + q!.impact("buy", p.sizeUsd));
    const pos: Position = {
      id: `${p.mint}-${cycle}`, mint: p.mint, sym: q!.sym, units: p.sizeUsd / fill, cost: p.sizeUsd + NETWORK_FEE_USD, entry: fill, stop: p.stop, take: p.take, risk: sh ? p.stop - fill : fill - p.stop, peak: q!.price, openedAt: m.now, entryLiq: q!.liq, by, strategy: p.strategy, kind: q!.kind, quoted: q!.price, sol: m.solPrice, side: sh ? "short" : "long",
    };
    s = { ...s, vault: { ...s.vault!, USDC: s.vault!.USDC - pos.cost }, positions: [pos, ...s.positions] };
    log(checks, "opened");
  });
  return mark(s, m);
}

/** The risk rules of the EMA 9 crossing, checks/crossing-plan.md. `fee` is a share of the trade and `network` dollars, both on each side. */
export const CROSSING = { start: 100, share: 0.1, stop: 0.03, take: 0.06, fee: 0.001, network: 0.0005 };
export type CrossingTrade = { openedAt: number; closedAt: number; entry: number; exit: number; /** Result as a share of the money in the trade, costs included. */ pnl: number; usd: number; reason: "take" | "stop" | "signal" | "open" };
export type CrossingResult = { trades: CrossingTrade[]; value: number; drawdown: number };

/**
 * Trades the readings of `analyzeMarket` one position at a time. A signal is known at a candle's close and filled at the next open.
 * A position left at the end is valued at the last close and marked "open". `everySignal` lets a sell signal close a winning position too.
 */
export function tradeCrossing(cs: Candle[], readings: { signal: "buy" | "sell" | null }[], from: number, { share = CROSSING.share, everySignal = false } = {}): CrossingResult {
  const { stop, take, fee, network } = CROSSING;
  const trades: CrossingTrade[] = [];
  let value = CROSSING.start;
  let peak = value;
  let drawdown = 0;
  let held: { t: number; entry: number; size: number } | null = null;
  const close = (t: number, exit: number, reason: CrossingTrade["reason"]) => {
    const { entry, size, t: openedAt } = held!;
    const usd = (size - network) * (1 - fee) * (exit / entry) * (1 - fee) - network - size;
    value += usd;
    trades.push({ openedAt, closedAt: t, entry, exit, pnl: usd / size, usd, reason });
    peak = Math.max(peak, value);
    drawdown = Math.max(drawdown, 1 - value / peak);
    held = null;
  };
  for (let i = 1; i < cs.length; i++) {
    const c = cs[i];
    if (c.t < from) continue;
    const signal = readings[i - 1].signal;
    if (held && signal === "sell" && (everySignal || cs[i - 1].c <= (held as { entry: number }).entry)) close(c.t, c.o, "signal");
    else if (!held && signal === "buy" && value > 1) held = { t: c.t, entry: c.o, size: value * share };
    if (!held) continue;
    const { entry } = held as { entry: number };
    if (c.l <= entry * (1 - stop)) close(c.t, Math.min(c.o, entry * (1 - stop)), "stop");
    else if (c.h >= entry * (1 + take)) close(c.t, Math.max(c.o, entry * (1 + take)), "take");
  }
  if (held) close(cs[cs.length - 1].t, cs[cs.length - 1].c, "open");
  return { trades, value, drawdown };
}
