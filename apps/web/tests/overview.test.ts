import { describe, expect, test } from "vitest";
import type { Closed } from "@/lib/terminal/engine";
import { byDay, byPair, exits, ladder, profit } from "@/lib/terminal/overview";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 28, 15).getTime();
const deal = (sym: string, pnl: number, back = 0, reason: Closed["reason"] = "stop") => ({ mint: sym, sym, pnl, closedAt: NOW - back * DAY, reason }) as Closed;

describe("overview", () => {
  const equity = [{ t: NOW - 3 * DAY, value: 1_000, net: 1_000 }, { t: NOW - 2 * DAY, value: 1_050, net: 1_000 }, { t: NOW - DAY / 2, value: 1_530, net: 1_500 }];
  test("a deposit is not a profit, and a period starts from the profit before it", () => {
    expect(profit(equity, "all", NOW, 1_540, 1_500)).toMatchObject({ gain: 40, share: 40 / 1_500 });
    expect(profit(equity, "day", NOW, 1_540, 1_500).gain).toBe(-10);
    expect(profit(equity, "day", NOW, 1_540, 1_500).points[0]).toEqual({ t: NOW - DAY, v: 0 });
    expect(profit(equity, "month", NOW, 1_540, 1_500).gain).toBe(40);
    expect(profit([], "all", NOW, 0, 0)).toMatchObject({ gain: 0, share: 0 });
  });
  test("days keep their wins, losses and gaps", () => {
    const d = byDay([deal("A", 5), deal("B", -3), deal("C", 2, 2)], NOW, 3);
    expect(d.map((x) => [x.won, x.lost, x.pnl])).toEqual([[1, 0, 2], [0, 0, 0], [1, 1, 2]]);
  });
  test("rare exit reasons are summed, pairs are ranked by effect", () => {
    const c = [deal("A", 5), deal("A", 5), deal("B", -30, 0, "take"), deal("C", 1, 0, "time"), deal("D", 1, 0, "ai"), deal("E", 1, 0, "manual")];
    expect(exits(c)).toEqual([{ reason: "stop", n: 2 }, { reason: "take", n: 1 }, { reason: "time", n: 1 }, { reason: null, n: 2 }]);
    expect(byPair(c, 2)).toEqual([{ mint: "B", sym: "B", n: 1, pnl: -30 }, { mint: "A", sym: "A", n: 2, pnl: 10 }]);
  });
  test("the ladder runs from target to stop and always shows entry and price", () => {
    for (const now of [80, 95, 101, 130]) {
      const l = ladder({ entry: 100, stop: 95, take: 110 }, now);
      expect(l.map((r) => r.mark).filter(Boolean)).toEqual(["take", "entry", "stop"]);
      expect(l.filter((r) => r.now)).toHaveLength(1);
      expect(l.every((r, i) => !i || r.price < l[i - 1].price)).toBe(true);
    }
  });
});
