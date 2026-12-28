import { describe, expect, test } from "vitest";
import { structure } from "@/lib/terminal/structure";
import type { Candle } from "@/lib/terminal/types";

const M = 900_000;
/** Candles that run through the given closes, with wicks of 0.2. */
const path = (closes: number[]): Candle[] => closes.map((c, i) => { const o = i ? closes[i - 1] : c; return { t: i * M, o, c, h: Math.max(o, c) + 0.2, l: Math.min(o, c) - 0.2, v: 1 }; });
const leg = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);

describe("market structure", () => {
  const rise = [100, ...leg(100, 106, 6), ...leg(106, 103, 5), ...leg(103, 110, 7)];
  test("a close above the last high is a continued rise, and the zone is the last falling candle before it", () => {
    const s = structure(path(rise));
    expect(s.up).toBe(true);
    expect(s.breaks).toMatchObject([{ up: true, turn: false, price: 106.2 }]);
    const block = s.areas.find((a) => a.kind === "block")!;
    expect(block.up).toBe(true);
    expect(block.from).toBeCloseTo(102.8);
  });
  test("falling through the last low after a rise is a change of character", () => {
    const s = structure(path([...rise, ...leg(110, 101, 9)]));
    expect(s.up).toBe(false);
    expect(s.breaks.at(-1)).toMatchObject({ up: false, turn: true });
  });
  test("a wick above a high without a close there is a sweep, not a break", () => {
    const bars = path([100, ...leg(100, 106, 6), ...leg(106, 103, 5), 104]);
    bars.at(-1)!.h = 107;
    const s = structure(bars);
    expect(s.breaks).toHaveLength(0);
    expect(s.sweep).toMatchObject({ up: true, price: 106.2 });
  });
  test("a gap between the first and third candle is found, and goes once a candle closes beyond it", () => {
    const bars = path([100, 100.1, 100, 100.1, 104, 104.2]);
    bars[5].l = 103.9;
    expect(structure(bars).areas).toMatchObject([{ kind: "gap", up: true }]);
    expect(structure(path([100, 100.1, 100, 100.1, 104, 104.2, 99])).areas.filter((a) => a.up)).toHaveLength(0);
  });
  test("later candles never change breaks already found, and short input is fine", () => {
    const bars = path([...rise, ...leg(110, 101, 9), ...leg(101, 112, 9)]);
    const all = structure(bars).breaks;
    for (let n = 1; n < bars.length; n++) for (const b of structure(bars.slice(0, n)).breaks) expect(all).toContainEqual(b);
    expect(structure([])).toMatchObject({ up: null, areas: [], place: null });
  });
});
