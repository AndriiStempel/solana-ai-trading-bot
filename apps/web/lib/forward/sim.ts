/**
 * Compares fixed ideas on the same hourly candles with virtual money. The rules are written down in checks/forward-plan.md;
 * changing one here means it starts over as a new idea. Nothing in the bot uses them.
 */
export type Bar = { t: number; o: number; h: number; l: number; c: number };
export type Coin = { sym: string; /** One-way cost of a $1,000 trade, as a share. */ cost: number; bars: Bar[] };
export const IDEAS = ["current", "short", "tide", "hedged", "month", "weak", "deep"] as const;
export type Idea = (typeof IDEAS)[number];
/** What still runs on new prices. The others lost in both old periods. */
export const LIVE = ["current", "deep", "month"] as const satisfies Idea[];
export type Trade = { sym: string; side: 1 | -1; from: number; to: number; share: number };
export type Run = { total: number; drawdown: number; trades: Trade[]; open: number; wins: number };

export const HOUR = 3_600_000;
const DAY = 24;
const SHORT_DAY = 0.0003;
const EXITS: Record<Idea, { target: number; stop: number; hold: number }> = {
  current: { target: 0.3, stop: 0.1, hold: 24 }, short: { target: 0.04, stop: 0.06, hold: 48 }, tide: { target: 0.04, stop: 0.06, hold: 48 },
  hedged: { target: 0.04, stop: 0.06, hold: 48 }, month: { target: Infinity, stop: Infinity, hold: 5 * DAY }, weak: { target: Infinity, stop: Infinity, hold: 7 * DAY },
  deep: { target: Infinity, stop: 0.15, hold: 72 },
};

type Grid = { from: number; n: number; coins: { sym: string; cost: number; bar: (Bar | undefined)[]; vol: Float64Array }[]; sol: number; solMean: Float64Array };

/** Lines the coins up by hour and works out what every idea needs from closed candles. */
export function grid(coins: Coin[]): Grid {
  let from = Infinity;
  let to = -Infinity;
  for (const c of coins) if (c.bars.length) { from = Math.min(from, c.bars[0].t); to = Math.max(to, c.bars[c.bars.length - 1].t); }
  const n = Math.round((to - from) / HOUR) + 1;
  const rows = coins.map(({ sym, cost, bars }) => {
    const bar: (Bar | undefined)[] = new Array(n);
    for (const b of bars) bar[Math.round((b.t - from) / HOUR)] = b;
    const vol = new Float64Array(n).fill(NaN);
    let [s, q, k] = [0, 0, 0];
    const r = (i: number) => (bar[i] && bar[i - 1] ? Math.log(bar[i]!.c / bar[i - 1]!.c) : NaN);
    for (let i = 1; i < n; i++) {
      const x = r(i);
      if (Number.isFinite(x)) { s += x; q += x * x; k++; }
      const y = i > 96 ? r(i - 96) : NaN;
      if (Number.isFinite(y)) { s -= y; q -= y * y; k--; }
      if (k === 96) vol[i] = Math.sqrt(Math.max(0, q / 96 - (s / 96) ** 2));
    }
    return { sym, cost, bar, vol };
  });
  const sol = rows.findIndex((c) => c.sym === "SOL");
  const solMean = new Float64Array(n).fill(NaN);
  let [sum, seen] = [0, 0];
  for (let i = 0; i < n; i++) {
    const [a, b] = [rows[sol].bar[i], rows[sol].bar[i - 480]];
    if (a) { sum += a.c; seen++; }
    if (b) { sum -= b.c; seen--; }
    if (seen === 480) solMean[i] = sum / 480;
  }
  return { from, n, coins: rows, sol, solMean };
}

type Open = { j: number; side: 1 | -1; at: number; entry: number; size: number; hedge: number | null };

/** Runs one idea from `start` to the last candle. Open trades are valued at the last price; only closed ones count as won or lost. */
export function simulate(g: Grid, idea: Idea, start: number): Run {
  const exit = EXITS[idea];
  const sol = g.coins[g.sol];
  const close = (j: number, i: number) => g.coins[j].bar[i]?.c ?? NaN;
  const move = (j: number, i: number, h: number) => Math.log(close(j, i) / close(j, i - h));
  /** Average close of the last 24 hours; not a number while one is missing. */
  const mean24 = (j: number, i: number) => { let a = 0; for (let k = 0; k < 24; k++) a += close(j, i - k); return a / 24; };
  const trades: Trade[] = [];
  const rested = new Map<number, number>();
  let open: Open[] = [];
  let cash = 1;
  let peak = 1;
  let drawdown = 0;
  let total = 1;
  /** Result of a trade as a share of its size, after costs, if it ended at this price. */
  const result = (p: Open, price: number, i: number, solPrice: number) => {
    const days = (i - p.at) / DAY;
    const own = p.side * (price / p.entry - 1) - 2 * g.coins[p.j].cost - (p.side < 0 ? SHORT_DAY * days : 0);
    if (p.hedge === null) return own;
    return own - p.side * (solPrice / p.hedge - 1) - 2 * sol.cost - (p.side > 0 ? SHORT_DAY * days : 0);
  };
  const last: number[] = g.coins.map(() => NaN);
  for (let i = Math.max(1, Math.round((start - g.from) / HOUR)); i < g.n; i++) {
    g.coins.forEach((c, j) => { if (c.bar[i]) last[j] = c.bar[i]!.c; });
    const now = g.from + (i + 1) * HOUR;
    open = open.filter((p) => {
      const b = g.coins[p.j].bar[i];
      const late = i - p.at >= exit.hold;
      let price: number | null = null;
      if (b && p.hedge === null) {
        const stop = p.entry * (1 - p.side * exit.stop);
        const target = p.entry * (1 + p.side * exit.target);
        if (Number.isFinite(exit.stop) && (p.side > 0 ? b.l <= stop : b.h >= stop)) price = p.side > 0 ? Math.min(stop, b.o) : Math.max(stop, b.o);
        else if (Number.isFinite(exit.target) && (p.side > 0 ? b.h >= target : b.l <= target)) price = p.side > 0 ? Math.max(target, b.o) : Math.min(target, b.o);
        else if (late || (idea === "deep" && b.c > mean24(p.j, i))) price = b.c;
      } else if (b) {
        const gap = p.side * (b.c / p.entry - last[g.sol] / p.hedge!);
        if (late || gap <= -exit.stop || gap >= exit.target) price = b.c;
      } else if (late) price = last[p.j];
      if (price === null) return true;
      const share = result(p, price, i, last[g.sol]);
      cash += p.size * share;
      trades.push({ sym: g.coins[p.j].sym, side: p.side, from: g.from + (p.at + 1) * HOUR, to: now, share });
      rested.set(p.j, i);
      return false;
    });
    total = cash + open.reduce((a, p) => a + p.size * result(p, last[p.j], i, last[g.sol]), 0);
    peak = Math.max(peak, total);
    drawdown = Math.max(drawdown, 1 - total / peak);
    if (total <= 0) break;

    /* Entries, at the close just seen. */
    const enter = (j: number, side: 1 | -1, size: number, hedged = false) => open.push({ j, side, at: i, entry: close(j, i), size: size * total, hedge: hedged ? close(g.sol, i) : null });
    const midnight = now % (DAY * HOUR) === 0;
    if (idea === "month") {
      const back = move(g.sol, i, 28 * DAY);
      if (midnight && Math.floor(now / (DAY * HOUR)) % 5 === 0 && Number.isFinite(back) && !open.length) enter(g.sol, back > 0 ? 1 : -1, 0.5);
    } else if (idea === "weak") {
      if (midnight && new Date(now).getUTCDay() === 1 && !open.length && Number.isFinite(close(g.sol, i)))
        g.coins.map((_, j) => ({ j, m: j === g.sol ? NaN : move(j, i, 14 * DAY) })).filter((x) => Number.isFinite(x.m)).sort((a, b) => a.m - b.m).slice(0, 5).forEach((x) => enter(x.j, -1, 0.1, true));
    } else {
      const falling = close(g.sol, i) < g.solMean[i];
      const known = Number.isFinite(g.solMean[i]);
      const found: { j: number; side: 1 | -1; z: number }[] = [];
      g.coins.forEach((c, j) => {
        if (open.some((p) => p.j === j) || i - (rested.get(j) ?? -9) < 3) return;
        if (idea === "hedged") {
          const z = (move(j, i, 24) - move(g.sol, i, 24)) / (c.vol[i] * Math.sqrt(24));
          if (j !== g.sol && z < -3) found.push({ j, side: 1, z: -z });
          return;
        }
        if (idea === "deep") {
          const z = move(j, i, 24) / (c.vol[i] * Math.sqrt(24));
          if (z < -3 && close(g.sol, i) / close(g.sol, i - 24) > 0.95) found.push({ j, side: 1, z: -z });
          return;
        }
        const z = move(j, i, 4) / (c.vol[i] * 2);
        if (idea === "current" ? z < -3 : idea === "tide" && known && !falling && z < -3) found.push({ j, side: 1, z: -z });
        else if (idea !== "current" && known && falling && z > 3) found.push({ j, side: -1, z });
      });
      found.sort((a, b) => b.z - a.z).slice(0, 5 - open.length).forEach((x) => enter(x.j, x.side, 0.1, idea === "hedged"));
    }
  }
  return { total: total - 1, drawdown, trades, open: open.length, wins: trades.filter((x) => x.share > 0).length };
}
