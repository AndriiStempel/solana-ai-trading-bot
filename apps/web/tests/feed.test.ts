import { describe, expect, test, vi } from "vitest";
import { catchUp } from "@/lib/client/market";
import { Feed } from "@/lib/market/feed";
import * as e from "@/lib/terminal/engine";
import { BAR } from "@/lib/terminal/signals";
import type { Candle } from "@/lib/terminal/types";
import { SOL_MINT } from "@/lib/terminal/world";
import { pair } from "./helpers";

const NOW = 1_797_800_400_000 - (1_797_800_400_000 % BAR) + 60_000;
const flat = (n: number, price = 100): Candle[] => Array.from({ length: n }, (_, i) => ({ t: NOW - 60_000 - (n - i) * BAR, o: price, h: price, l: price, c: price, v: 10 }));
const feed = (bars: Candle[]) => {
  const f = new Feed();
  f.setPairs([pair(SOL_MINT, { kind: "major" }), pair("AAA", { price: 100 })]);
  f.setBars(SOL_MINT, flat(100));
  f.setBars("AAA", bars);
  return f;
};
const holding = (): e.State => {
  const m = { now: NOW - 8 * BAR, solPrice: 100, regime: null, quote: () => null };
  const s = e.deposit(e.emptyState(), "USDC", 8_000, m);
  return { ...s, running: true, positions: [{ id: "x", mint: "AAA", sym: "AAA", units: 1, cost: 100, entry: 100, stop: 95, take: 115, risk: 5, peak: 100, openedAt: m.now, entryLiq: 1e6, by: "rules", strategy: "trend", kind: "meme", quoted: 100, sol: 100 }] };
};

describe("time while the page was closed", () => {
  test("a stop crossed and recovered in between still closes the trade, at the time it happened", () => {
    const bars = flat(100);
    bars[96] = { ...bars[96], l: 90 };
    const s = catchUp(holding(), feed(bars), NOW - 6 * BAR, NOW);
    expect(s.positions).toHaveLength(0);
    expect(s.closed[0].reason).toBe("stop");
    expect(s.closed[0].pnl).toBeLessThan(-4);
    expect(s.closed[0].closedAt).toBeLessThan(NOW - 2 * BAR);
    expect(s.running).toBe(true);
  });
  test("an earlier dip, before the page closed, changes nothing and nothing new is bought", () => {
    const bars = flat(100);
    bars[90] = { ...bars[90], l: 90 };
    const s = catchUp(holding(), feed(bars), NOW - 6 * BAR, NOW);
    expect(s.positions).toHaveLength(1);
    expect(s.closed).toHaveLength(0);
  });
});

test("a held pair stays in the list after it leaves the top, and rising pairs load first", () => {
  vi.useFakeTimers({ now: NOW });
  const f = new Feed();
  f.setPairs([pair("DOWN", { ch24h: -0.2 }), pair("UP", { ch24h: 0.3 }), pair("BAD", { ch24h: 0.9, block: "thin" }), pair(SOL_MINT)]);
  expect(f.queue).toEqual([SOL_MINT, "UP", "DOWN", "BAD"]);
  f.setPairs([pair(SOL_MINT)], ["DOWN"]);
  expect(f.pairs.map((p) => p.mint)).toEqual([SOL_MINT, "DOWN"]);
  vi.useRealTimers();
});

test("quarter hours without a price become flat candles, so the row has no holes", () => {
  vi.useFakeTimers({ now: NOW });
  const f = feed(flat(100));
  f.tick("AAA", 101, NOW);
  f.tick("AAA", 103, NOW + 4 * BAR);
  const { bars, form } = f.tracks.get("AAA")!;
  expect(bars.slice(-4).map((b) => b.c)).toEqual([101, 101, 101, 101]);
  expect(bars.every((b, i) => !i || b.t - bars[i - 1].t === BAR)).toBe(true);
  expect(form!.o).toBe(103);
  vi.useRealTimers();
});
