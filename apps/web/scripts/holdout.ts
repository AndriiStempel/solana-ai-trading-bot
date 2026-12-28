// Adds hourly candles from before 10 November, for tradable pairs, into data/holdout. No rule has been tuned on them:
// they are for one final check of rules that are already fixed. Can be stopped and started again; about 20 minutes without keys.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchCandles } from "../lib/market/gecko";
import { impact } from "../lib/terminal/fills";
import type { Snapshot } from "../lib/terminal/snapshot";
import type { Candle, Pair } from "../lib/terminal/types";

const read = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
const { pairs } = read<{ pairs: Pair[] }>("data/raw/pairs.json");
const pools = read<Record<string, string>>("data/raw/pools.json");
/** Coins cheap enough to trade: at most 0.4% one way for $1,000. */
const { depth } = read<Snapshot>("public/snapshot.json");
const cheap = pairs.filter((p) => !p.block && (impact(depth[p.mint], "buy", 1_000, p.liq) + impact(depth[p.mint], "sell", 1_000, p.liq)) / 2 <= 0.004);
const END = Date.UTC(2026, 10, 10);
mkdirSync("data/holdout", { recursive: true });
for (const page of [1, 2, 3, 4]) {
  for (const p of cheap) {
    const file = `data/holdout/${p.mint}.${page}.json`;
    if (existsSync(file)) continue;
    let until = END;
    if (page > 1) {
      const before = `data/holdout/${p.mint}.${page - 1}.json`;
      if (!existsSync(before)) continue;
      const newer = read<Candle[]>(before);
      if (!newer.length) continue;
      until = newer[0].t;
    }
    try {
      const cs = (await fetchCandles(pools[p.mint], p.mint, "1h", 1000, until)).filter((c) => c.t < until);
      writeFileSync(file, JSON.stringify(cs));
      console.log(page, p.sym, cs.length);
    } catch (e) {
      console.log("failed", page, p.sym, String(e));
    }
  }
}
console.log("finished");
