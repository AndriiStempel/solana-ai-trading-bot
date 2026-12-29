// The EMA 9 crossing on SOL, checks/crossing-plan.md. Writes public/crossing.json with the candles, every trade and the totals.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { unzip } from "../lib/forward/data";
import { fetchCandles } from "../lib/market/gecko";
import { analyzeMarket } from "../lib/terminal/analyst";
import { tradeCrossing } from "../lib/terminal/engine";
import { fillGaps } from "../lib/terminal/indicators";
import type { Candle } from "../lib/terminal/types";

const SOL = "So11111111111111111111111111111111111111112";
const POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const STEP = 900_000;
const FROM = Date.UTC(2026, 11, 21);
const TO = Date.UTC(2026, 11, 29);

/** Monthly 15-minute files of SOL/USDT, kept in data/sol between runs. */
async function archive(months: string[]): Promise<Candle[]> {
  mkdirSync("data/sol", { recursive: true });
  const parts = await Promise.all(months.map(async (m) => {
    const file = `data/sol/${m}.csv`;
    if (!existsSync(file)) {
      const r = await fetch(`https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/spot/monthly/klines/SOLUSDT/15m/SOLUSDT-15m-${m}.zip`);
      if (!r.ok) throw new Error(`${m}: ${r.status}`);
      writeFileSync(file, unzip(Buffer.from(await r.arrayBuffer())));
    }
    return readFileSync(file, "utf8").split("\n").flatMap((line) => {
      const f = line.split(",").map(Number);
      return f[0] > 0 ? [{ t: f[0] > 1e14 ? f[0] / 1000 : f[0], o: f[1], h: f[2], l: f[3], c: f[4], v: f[7] }] : [];
    });
  }));
  return parts.flat().sort((a, b) => a.t - b.t);
}

const summary = (cs: Candle[], from: number) => {
  const readings = analyzeMarket(cs);
  const first = cs.find((c) => c.t >= from)!;
  const run = (o: Parameters<typeof tradeCrossing>[3]) => {
    const r = tradeCrossing(cs, readings, from, o);
    return { total: r.value / 100 - 1, trades: r.trades.length, wins: r.trades.filter((x) => x.usd > 0).length, drawdown: r.drawdown };
  };
  return { hold: cs[cs.length - 1].c / first.o - 1, main: run({}), whole: run({ share: 1 }), every: run({ everySignal: true }), everyWhole: run({ everySignal: true, share: 1 }) };
};

async function main() {
  const [page, months] = [await fetchCandles(POOL, SOL, "15m", 1000, TO), Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2024, 11 + i, 1)).toISOString().slice(0, 7))];
  const cs = fillGaps(page.filter((c) => c.t < TO), STEP, TO - STEP);
  if (cs[0].t > FROM - 100 * STEP || cs[cs.length - 1].t !== TO - STEP) throw new Error("candles do not cover the period");
  const long = await archive(months);
  const { trades } = tradeCrossing(cs, analyzeMarket(cs), FROM);
  const out = { pool: POOL, from: FROM, to: TO, gaps: cs.length - page.filter((c) => c.t < TO).length, ...summary(cs, FROM), long: { from: Date.UTC(2025, 0, 1), to: long[long.length - 1].t + STEP, ...summary(long, Date.UTC(2025, 0, 1)) }, trades, candles: cs.map((c) => [c.t / 1000, c.o, c.h, c.l, c.c, Math.round(c.v)]) };
  writeFileSync("public/crossing.json", JSON.stringify(out));
  console.log(JSON.stringify({ ...out, trades: undefined, candles: cs.length }, null, 1));
  for (const x of trades) console.log(new Date(x.openedAt).toISOString().slice(5, 16), new Date(x.closedAt).toISOString().slice(5, 16), x.entry.toFixed(2), x.exit.toFixed(2), (x.pnl * 100).toFixed(2), x.reason);
}
void main();
