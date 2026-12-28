// Collects a real market snapshot into data/raw: pairs, 15-minute candles and Jupiter depth.
// It can be stopped and started again; finished pairs are skipped. Takes about 45 minutes without keys.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchBusiestPool, fetchCandles, fetchTopPools, fetchTrades } from "../lib/market/gecko";
import { fetchDepth, fetchPairs } from "../lib/market/jupiter";
import type { Pair } from "../lib/terminal/types";

const DIR = "data/raw";
mkdirSync(DIR, { recursive: true });
const load = <T>(name: string): T | null => (existsSync(`${DIR}/${name}.json`) ? (JSON.parse(readFileSync(`${DIR}/${name}.json`, "utf8")) as T) : null);
const save = (name: string, value: unknown) => writeFileSync(`${DIR}/${name}.json`, JSON.stringify(value));

const market = load<{ t: number; pairs: Pair[] }>("pairs") ?? { t: Date.now(), pairs: await fetchPairs() };
save("pairs", market);
console.log(market.pairs.length, "pairs,", market.pairs.filter((p) => !p.block).length, "tradable");
const order = [...market.pairs].sort((a, b) => Number(!!a.block) - Number(!!b.block));

async function candles() {
  const pools = load<Record<string, string>>("pools") ?? (await fetchTopPools(market.pairs.map((p) => p.mint)));
  save("pools", pools);
  for (const p of order) {
    if (load(`c-${p.mint}`) || !pools[p.mint]) continue;
    try {
      if (!p.block) {
        pools[p.mint] = (await fetchBusiestPool(p.mint)) ?? pools[p.mint];
        save("pools", pools);
      }
      const c = await fetchCandles(pools[p.mint], p.mint, "15m", 700);
      save(`c-${p.mint}`, c);
      console.log("candles", p.sym, c.length);
    } catch (e) {
      console.log("candles failed", p.sym, String(e));
    }
  }
  for (const p of order.slice(0, 48)) if (!load(`t-${p.mint}`) && pools[p.mint]) save(`t-${p.mint}`, await fetchTrades(pools[p.mint], p.mint).catch(() => []));
}
async function depth() {
  for (const p of order) {
    if (load(`d-${p.mint}`)) continue;
    const d = await fetchDepth(p).catch(() => null);
    if (d) save(`d-${p.mint}`, d);
  }
  console.log("depth done");
}
await Promise.all([candles(), depth()]);
console.log("finished");
