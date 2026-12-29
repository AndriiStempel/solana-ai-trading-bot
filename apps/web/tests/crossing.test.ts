import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeMarket } from "@/lib/terminal/analyst";
import { tradeCrossing } from "@/lib/terminal/engine";
import type { Candle } from "@/lib/terminal/types";

const data = JSON.parse(readFileSync("public/crossing.json", "utf8"));
const real: Candle[] = data.candles.map(([s, o, h, l, c, v]: number[]) => ({ t: s * 1000, o, h, l, c, v }));
const bar = (i: number, o: number, h: number, l: number, c: number): Candle => ({ t: i, o, h, l, c, v: 1 });
const say = (...s: ("buy" | "sell" | null)[]) => s.map((signal) => ({ signal }));
const cost = (exit: number, size = 10) => (size - 0.0005) * 0.999 * exit * 0.999 - 0.0005 - size;

describe("EMA 9 crossing", () => {
  it("does not know the future: later candles never change a reading or a finished trade", () => {
    const all = analyzeMarket(real);
    for (const n of [60, 333, 700, 998]) {
      expect(analyzeMarket(real.slice(0, n))).toEqual(all.slice(0, n));
      const part = tradeCrossing(real.slice(0, n), all.slice(0, n), data.from).trades.filter((x) => x.reason !== "open");
      expect(part).toEqual(data.trades.slice(0, part.length));
    }
  });

  it("buys only on a crossing with RSI under 70 and volume above its average", () => {
    const buys = analyzeMarket(real).flatMap((r, i) => (r.signal === "buy" ? [i] : []));
    expect(buys.length).toBeGreaterThan(5);
    const all = analyzeMarket(real);
    for (const i of buys) {
      const mean = real.slice(i - 20, i).reduce((a, c) => a + c.v, 0) / 20;
      expect(real[i].v).toBeGreaterThan(mean);
      expect(all[i].rsi!).toBeLessThan(70);
      expect(real[i].c).toBeGreaterThan(all[i].ema9!);
      expect(real[i - 1].c).toBeLessThanOrEqual(all[i - 1].ema9!);
    }
  });

  it("the published trades and total follow from the published candles", () => {
    const r = tradeCrossing(real, analyzeMarket(real), data.from);
    expect(r.trades).toEqual(data.trades);
    expect(r.value / 100 - 1).toBeCloseTo(data.main.total, 12);
  });

  it("fills at the next open, stops at −3% and counts the stop before the target", () => {
    const r = tradeCrossing([bar(0, 90, 90, 90, 90), bar(1, 100, 110, 90, 100)], say("buy", null), 0);
    expect(r.trades).toMatchObject([{ entry: 100, exit: 97, reason: "stop" }]);
    expect(r.trades[0].usd).toBeCloseTo(cost(0.97), 10);
  });

  it("takes +6%, and fills at the open when a candle opens beyond the stop", () => {
    expect(tradeCrossing([bar(0, 1, 1, 1, 1), bar(1, 100, 107, 99, 105)], say("buy", null), 0).trades[0]).toMatchObject({ exit: 106, reason: "take" });
    expect(tradeCrossing([bar(0, 1, 1, 1, 1), bar(1, 100, 101, 99, 100), bar(2, 90, 91, 89, 90)], say("buy", null, null), 0).trades[0]).toMatchObject({ exit: 90, reason: "stop" });
  });

  it("holds a winning trade through a sell signal unless told otherwise", () => {
    const cs = [bar(0, 1, 1, 1, 1), bar(1, 100, 103, 99, 102), bar(2, 102, 103, 101, 102)];
    expect(tradeCrossing(cs, say("buy", "sell", null), 0).trades[0].reason).toBe("open");
    expect(tradeCrossing(cs, say("buy", "sell", null), 0, { everySignal: true }).trades[0]).toMatchObject({ exit: 102, reason: "signal" });
  });
});
