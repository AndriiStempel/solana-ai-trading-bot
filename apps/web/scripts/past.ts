// Adds three weeks of candles from before the recording, for tradable pairs, into data/past.
// The rules are never tuned on them. Can be stopped and started again; takes about 20 minutes without keys.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchCandles } from "../lib/server/gecko";
import type { Candle, Pair } from "../lib/terminal/types";

const read = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
const { pairs } = read<{ pairs: Pair[] }>("data/raw/pairs.json");
const pools = read<Record<string, string>>("data/raw/pools.json");
mkdirSync("data/past", { recursive: true });
for (const page of [1, 2]) {
  for (const p of pairs.filter((x) => !x.block)) {
    const file = `data/past/${p.mint}.${page}.json`;
    if (existsSync(file)) continue;
    const newer = read<Candle[]>(page === 1 ? `data/raw/c-${p.mint}.json` : `data/past/${p.mint}.1.json`);
    if (!newer.length) continue;
    try {
      const cs = (await fetchCandles(pools[p.mint], p.mint, "15m", 1000, newer[0].t)).filter((c) => c.t < newer[0].t);
      writeFileSync(file, JSON.stringify(cs));
      console.log(page, p.sym, cs.length);
    } catch (e) {
      console.log("failed", page, p.sym, String(e));
    }
  }
}
console.log("finished");
