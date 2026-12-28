// Turns data/raw into public/snapshot.json, the recorded market used by the replay and the backtest.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "../lib/terminal/snapshot";
import type { Candle, Depth, Pair, Trade } from "../lib/terminal/types";

const read = <T>(name: string): T | undefined => (existsSync(`data/raw/${name}.json`) ? (JSON.parse(readFileSync(`data/raw/${name}.json`, "utf8")) as T) : undefined);
const { t, pairs } = read<{ t: number; pairs: Pair[] }>("pairs")!;
const all = <T>(prefix: string) => Object.fromEntries(pairs.flatMap((p) => { const v = read<T>(`${prefix}-${p.mint}`); return v ? [[p.mint, v]] : []; })) as Record<string, T>;
const candles = all<Candle[]>("c");
const snap = build(t, pairs, candles, all<Depth>("d"), all<Trade[]>("t"));
writeFileSync("public/snapshot.json", JSON.stringify(snap));
console.log(`${pairs.length} pairs, ${Object.keys(snap.bars).length} with candles, ${Object.keys(snap.depth).length} with depth, ${Object.keys(snap.trades).length} with trades`);
