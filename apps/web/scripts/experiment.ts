// Compares the first rules with the new ones and writes public/experiment.json.
// "unseen" is the three weeks before the recording, "week" is the recording the first rules were judged on.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_LIMITS } from "../lib/terminal/engine";
import { luck, type Experiment, type Outcome } from "../lib/terminal/experiment";
import { review } from "../lib/terminal/review";
import { OLD_RULES, RULES, type Rules } from "../lib/terminal/rules";
import { build, type Snapshot } from "../lib/terminal/snapshot";
import type { Candle } from "../lib/terminal/types";
import { backtest, Recording } from "../lib/terminal/world";

const read = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
const snap = read<Snapshot>("public/snapshot.json");
const past: Record<string, Candle[]> = {};
let end = Infinity;
for (const p of snap.pairs) {
  if (p.block) continue;
  const cs = [2, 1].flatMap((page) => { const f = `data/past/${p.mint}.${page}.json`; return existsSync(f) ? read<Candle[]>(f) : []; });
  if (cs.length) past[p.mint] = cs;
  if (p.sym === "SOL") end = cs[cs.length - 1].t;
}
const earlier = new Recording(build(end + 900_000, snap.pairs.filter((p) => !p.block), past, snap.depth, {}, 2_000));
const week = new Recording(snap);

const run = (rec: Recording, rules: Rules): Outcome => {
  const { ret, hold, drawdown, trades, wins, costs, closed, curve, from, to } = backtest(rec, DEFAULT_LIMITS, rules);
  const tally = (kind: "trend" | "range") => { const own = closed.filter((c) => c.strategy === kind); return { trades: own.length, pnl: own.reduce((a, c) => a + c.pnl, 0) }; };
  const step = Math.max(1, Math.floor(curve.length / 200));
  return { ret, hold, drawdown, trades, wins, costs, from, to, review: review(closed), strategies: { trend: tally("trend"), range: tally("range") }, luck: luck(closed), curve: curve.filter((_, i) => i % step === 0 || i === curve.length - 1).map((c) => ({ t: c.t, bot: Math.round(c.bot), hold: Math.round(c.hold) })) };
};
const names = ["sizing", "edge", "regime", "groups", "pace"] as const;
const both = (rules: Rules) => ({ unseen: run(earlier, rules), week: run(week, rules) });
const out: Experiment = { made: Date.now(), pairs: earlier.tracks.size, before: both(OLD_RULES), after: both(RULES), single: Object.fromEntries(names.map((n) => { const r = both({ ...OLD_RULES, [n]: true }); return [n, { unseen: r.unseen.ret, week: r.week.ret, trades: r.unseen.trades }]; })) as Experiment["single"] };
writeFileSync("public/experiment.json", JSON.stringify(out));

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
for (const k of ["unseen", "week"] as const) for (const w of ["before", "after"] as const) {
  const r = out[w][k];
  console.log(k, w, pct(r.ret), "SOL", pct(r.hold), "drawdown", pct(r.drawdown), `${r.wins}/${r.trades}`, "costs", r.costs.toFixed(0), JSON.stringify(r.review), new Date(r.from).toISOString(), new Date(r.to).toISOString());
}
for (const n of names) console.log("only", n, pct(out.single[n].unseen), pct(out.single[n].week), out.single[n].trades);
console.log(out.pairs, "pairs");
