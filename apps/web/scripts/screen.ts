// Old prices for checks/forward-plan.md. Used only to throw ideas out. Candles: market-data-binance-2024-2026.tgz.
import { readFileSync, readdirSync } from "node:fs";
import { grid, IDEAS, simulate, type Coin } from "../lib/forward/sim";
const COST: Record<string, number> = { USELESS: .29, GOAT: .27, ZEREBRO: .24, JTO: .19, CHILLGUY: .19, MET: .19, pippin: .19, MEW: .18, MOODENG: .17, $WIF: .16, GRIFFAIN: .16, KMNO: .15, PUMP: .15, BOME: .13, Bonk: .13, PENGU: .12, Fartcoin: .12, POPCAT: .12, PYTH: .09, JUP: .07, SOL: .03 };
const load = (dirs: string[]): Coin[] => {
  const names = [...new Set(dirs.flatMap((d) => readdirSync(d)))].map((f) => f.slice(0, -5)).filter((x) => (x in COST || x.startsWith("x-")) && x !== "x-RAYSOL");
  return names.map((x) => ({ sym: x, cost: (COST[x] ?? .29) / 100, bars: dirs.flatMap((d) => { try { return JSON.parse(readFileSync(`${d}/${x}.json`, "utf8")); } catch { return []; } }).sort((a, b) => a.t - b.t) }));
};
for (const [name, dirs, start] of [["2024", ["data/older24"], Date.UTC(2024, 0, 1)], ["2025-Nov 2026", ["data/older", "data/older26"], Date.UTC(2025, 0, 1)]] as const) {
  const g = grid(load([...dirs]));
  for (const idea of IDEAS) { const r = simulate(g, idea, start); const w = r.trades.filter((t) => t.share > 0), l = r.trades.filter((t) => t.share <= 0); const m = (x: typeof w) => (100 * x.reduce((a, t) => a + t.share, 0) / x.length).toFixed(2);
    console.log(name, idea.padEnd(8), "total", (r.total * 100).toFixed(1), "dd", (r.drawdown * 100).toFixed(1), "won", (100 * r.wins / r.trades.length).toFixed(1), "of", r.trades.length, "avg", m(w), m(l)); }
}
