import { equity, isShort, type Closed, type ExitReason, type Market, type Point, type Position, type State } from "./engine";

/**
 * Every figure about the account, worked out in one place so that no two screens can disagree.
 * total = realized + open + other. `other` is the price change of SOL lying in the account and of coins withdrawn as they are.
 */
export function summary(s: State, m: Market) {
  const value = equity(s, m);
  const total = value - s.net;
  const { won, lost, gain, loss } = s.tally;
  const worth = (p: Position) => { const now = m.quote(p.mint)?.price ?? p.entry; return (isShort(p) ? p.units * (p.entry - now) : p.units * now - p.cost); };
  const open = s.positions.reduce((a, p) => a + worth(p), 0);
  const realized = gain + loss;
  return { value, net: s.net, total, share: s.net > 0 ? total / s.net : 0, realized, open, other: total - realized - open, won, lost, gain, loss, closed: won + lost, winRate: won + lost ? won / (won + lost) : null, positions: s.positions.length };
}

export const PERIODS = ["day", "week", "month", "all"] as const;
export type Period = (typeof PERIODS)[number];
const DAY = 86_400_000;
const LENGTH: Record<Period, number> = { day: DAY, week: 7 * DAY, month: 30 * DAY, all: Infinity };

/** Profit over a period. Deposits and withdrawals are taken out, so moving money never looks like a gain. */
export function profit(equity: Point[], period: Period, now: number, value: number, net: number) {
  const all = [...equity.filter((p) => p.t < now), { t: now, value, net }].map((p) => ({ t: p.t, v: p.value - p.net }));
  const from = now - LENGTH[period];
  const before = all.filter((p) => p.t <= from).at(-1);
  /* An account younger than the period started with no profit. */
  const base = before?.v ?? 0;
  const points = [...(before ? [{ t: from, v: before.v }] : []), ...all.filter((p) => p.t > from)].map((p) => ({ t: p.t, v: p.v - base }));
  const put = Math.max(...equity.filter((p) => p.t >= from).map((p) => p.net), net, 0);
  const gain = value - net - base;
  return { points, gain, share: put > 0 ? gain / put : 0 };
}

export type DaySum = { t: number; won: number; lost: number; pnl: number };
/** Closed trades by calendar day of the viewer, oldest first, with quiet days in between kept. */
export function byDay(closed: Closed[], now: number, count: number): DaySum[] {
  const start = (t: number, back = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime(); };
  return Array.from({ length: count }, (_, i) => {
    const t = start(now, count - 1 - i);
    const own = closed.filter((c) => start(c.closedAt) === t);
    return { t, won: own.filter((c) => c.pnl > 0).length, lost: own.filter((c) => c.pnl <= 0).length, pnl: own.reduce((a, c) => a + c.pnl, 0) };
  });
}

/** The commonest exit reasons; the rest are summed under null. */
export function exits(closed: Closed[], top = 3): { reason: ExitReason | null; n: number }[] {
  const n = new Map<ExitReason, number>();
  for (const c of closed) n.set(c.reason, (n.get(c.reason) ?? 0) + 1);
  const all = [...n].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n);
  const rest = all.slice(top).reduce((a, x) => a + x.n, 0);
  return [...all.slice(0, top), ...(rest ? [{ reason: null, n: rest }] : [])];
}

export function byPair(closed: Closed[], top = 5): { mint: string; sym: string; n: number; pnl: number }[] {
  const m = new Map<string, { mint: string; sym: string; n: number; pnl: number }>();
  for (const c of closed) {
    const x = m.get(c.mint) ?? { mint: c.mint, sym: c.sym, n: 0, pnl: 0 };
    m.set(c.mint, { ...x, n: x.n + 1, pnl: x.pnl + c.pnl });
  }
  return [...m.values()].sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)).slice(0, top);
}

export type Rung = { price: number; mark: "take" | "entry" | "stop" | null; now: boolean };
/** Price levels from the target down to the stop, with the entry and the current price on their nearest steps. */
export function ladder(p: Pick<Position, "entry" | "stop" | "take">, now: number, steps = 11): Rung[] {
  const size = (p.take - p.stop) / (steps - 1);
  const at = (price: number) => Math.max(0, Math.min(steps - 1, Math.round((p.take - price) / size)));
  const entry = Math.max(1, Math.min(steps - 2, at(p.entry)));
  return Array.from({ length: steps }, (_, i) => ({ price: i === entry ? p.entry : p.take - i * size, mark: i === 0 ? "take" : i === steps - 1 ? "stop" : i === entry ? "entry" : null, now: i === at(now) }));
}
