import { describe, expect, test } from "vitest";
import { apply } from "@/lib/terminal/actions";
import * as e from "@/lib/terminal/engine";
import { buy, features, funded, market, NOW } from "./helpers";

const HOUR = 3_600_000;
const open = (s = funded(), over = {}) => e.runCycle(s, 1, "rules", [buy("AAA", over)], market({ AAA: { price: 100 } }));

describe("money", () => {
  test("deposit and withdraw move the same amount and nothing is lost", () => {
    const s = funded(4_000);
    expect(s.wallet.USDC + s.vault!.USDC).toBe(e.START.USDC);
    const back = e.withdraw(s, "USDC", 4_000, market({}));
    expect(back.wallet.USDC).toBe(e.START.USDC);
    expect(back.net).toBe(0);
  });
  test.each([0, -5, NaN, Infinity, 1e9])("rejects the amount %s", (n) => {
    expect(() => e.deposit(e.emptyState(), "USDC", n, market({}))).toThrow(e.MoneyError);
    expect(() => e.withdraw(funded(), "USDC", n, market({}))).toThrow(e.MoneyError);
  });
  test("withdrawal works while the bot runs, is paused or has hit its limits", () => {
    const s = { ...funded(), pausedUntil: NOW + HOUR, limits: { ...e.SIX_LIMITS, maxDailyLossUsd: 5 } };
    expect(e.withdraw(s, "USDC", 5_000, market({})).vault!.USDC).toBe(0);
  });
  test("withdraw all sells positions first or hands over the tokens, and stops the bot", () => {
    const m = market({ AAA: { price: 110 } });
    const sold = e.withdrawAll(open(), true, m);
    expect(sold.positions).toHaveLength(0);
    expect(sold.vault!.USDC).toBe(0);
    expect(sold.running).toBe(false);
    expect(sold.closed[0].reason).toBe("withdraw");
    const kept = e.withdrawAll(open(), false, m);
    expect(kept.wallet.tokens.AAA.units).toBeCloseTo(open().positions[0].units);
    expect(e.equity(kept, m)).toBe(0);
  });
});

describe("entries", () => {
  test("buys within limits and pays the price impact and the network fee", () => {
    const s = open();
    const [p] = s.positions;
    expect(p.entry).toBeCloseTo(100.1);
    expect(s.vault!.USDC).toBeCloseTo(5_000 - 500 - 0.01);
    expect(e.equity(s, market({ AAA: { price: 100 } }))).toBeLessThan(5_000);
  });
  test("the same cycle never runs twice, also after a restart", () => {
    const saved = JSON.parse(JSON.stringify(open())) as e.State;
    const m = market({ AAA: { price: 100 }, BBB: { price: 100 } });
    expect(e.runCycle(saved, 1, "rules", [buy("BBB")], m)).toBe(saved);
    expect(e.runCycle(saved, 2, "rules", [buy("BBB")], m).positions).toHaveLength(2);
  });
  test("a stopped bot opens nothing", () => {
    expect(open({ ...funded(), running: false }).positions).toHaveLength(0);
  });
  const blocked: [e.CheckId, Partial<e.Proposal>, object, Partial<e.State>?][] = [
    ["confidence", { confidence: 0.4 }, {}],
    ["fresh", {}, { at: NOW - e.STALE_MS - 1 }],
    ["token", {}, { block: "issuer" }],
    ["liquidity", {}, { liq: 50_000 }],
    ["stop", { stop: 0 }, {}],
    ["stop", { stop: 101 }, {}],
    ["reward", { take: 101 }, {}],
    ["slippage", {}, { cost: 0.02 }],
    ["size", { sizeUsd: 0 }, {}],
    ["cash", { sizeUsd: 1_000 }, {}, { vault: { USDC: 10, SOL: 50 } }],
    ["pause", {}, {}, { pausedUntil: NOW + 1 }],
    ["slots", {}, {}, { limits: { ...e.SIX_LIMITS, maxPositions: 0 } }],
  ];
  test.each(blocked)("risk check %s blocks the trade", (id, over, quote, state) => {
    const s = e.runCycle({ ...funded(), ...state }, 1, "claude", [buy("AAA", over)], market({ AAA: { price: 100, ...quote } }));
    expect(s.positions).toHaveLength(0);
    expect(s.decisions[0].outcome).toBe("blocked");
    expect(s.decisions[0].checks.filter((c) => !c.ok).map((c) => c.id)).toContain(id);
  });
  test("a pair is not bought twice, nor right after it was closed", () => {
    const m = market({ AAA: { price: 100 } });
    expect(e.runCycle(open(), 2, "rules", [buy("AAA")], m).positions).toHaveLength(1);
    const closed = e.closePosition(open(), open().positions[0].id, m, "manual");
    expect(e.runCycle(closed, 2, "rules", [buy("AAA")], m).positions).toHaveLength(0);
  });
  test("a daily loss halts new entries until the next UTC day", () => {
    const s = e.closePosition(open(), open().positions[0].id, market({ AAA: { price: 30 } }), "stop");
    expect(e.runCycle({ ...s, limits: { ...s.limits, maxDailyLossUsd: 100 } }, 2, "rules", [buy("BBB")], market({ BBB: { price: 100 } })).positions).toHaveLength(0);
    const daily = (now: number) => e.check({ ...s, limits: { ...s.limits, maxDailyLossUsd: 100 } }, buy("BBB"), market({ BBB: { price: 100 } }, now)).find((c) => c.id === "daily")!.ok;
    expect([daily(NOW), daily(NOW + 24 * HOUR)]).toEqual([false, true]);
  });
  test("a streak of losses pauses the bot", () => {
    let s = funded();
    for (let i = 0; i < 4; i++) {
      s = e.runCycle(s, i + 1, "rules", [buy(`T${i}`, { sizeUsd: 100 })], market({ [`T${i}`]: { price: 100 } }));
      s = e.closePosition(s, s.positions[0].id, market({ [`T${i}`]: { price: 98 } }), "stop");
    }
    expect(s.pausedUntil).toBe(NOW + e.PAUSE_MS);
  });
});

describe("exits run in code", () => {
  const at = (price: number, over = {}, now = NOW + HOUR) => e.manage(open(), market({ AAA: { price, ...over } }, now));
  test.each([[96.9, "stop"], [106.1, "take"]] as const)("price %s closes by %s", (p, reason) => {
    expect(at(p).closed[0].reason).toBe(reason);
  });
  test("the stop trails the peak and never moves down", () => {
    const up = at(104);
    expect(up.positions[0].stop).toBeCloseTo(104 - up.positions[0].risk);
    const same = e.manage(up, market({ AAA: { price: 102 } }, NOW + 2 * HOUR));
    expect(same.positions[0].stop).toBe(up.positions[0].stop);
    expect(e.manage(same, market({ AAA: { price: 100.5 } }, NOW + 2 * HOUR)).closed[0].reason).toBe("trail");
  });
  test("closes on time, on falling liquidity and on a broken signal", () => {
    expect(at(100, {}, NOW + 25 * HOUR).closed[0].reason).toBe("time");
    expect(at(100, { liq: 500_000 }).closed[0].reason).toBe("liquidity");
    expect(e.runCycle(open(), 2, "rules", [], market({ AAA: { price: 100, features: features({ score: 20 }) } })).closed[0].reason).toBe("signal");
  });
  test("does not act on a stale price", () => {
    expect(at(50, { at: NOW }).positions).toHaveLength(1);
  });
  test("still protects positions when the bot is stopped", () => {
    expect(e.manage({ ...open(), running: false }, market({ AAA: { price: 90 } })).closed).toHaveLength(1);
  });
});

describe("actions from the interface", () => {
  const m = market({ AAA: { price: 100 } });
  test("close everything also stops the bot", () => {
    const s = apply(open(), { type: "closeAll" }, m);
    expect([s.positions.length, s.running]).toEqual([0, false]);
  });
  test("limits outside the range and unknown actions are refused", () => {
    expect(() => apply(funded(), { type: "limits", limits: { ...e.SIX_LIMITS, maxTradeUsd: 1e9 } }, m)).toThrow();
    expect(() => apply(funded(), { type: "limits", limits: { ...e.SIX_LIMITS, sideways: 1 as never } }, m)).toThrow();
    expect(() => apply(funded(), { type: "limits", limits: { ...e.SIX_LIMITS, maxPositions: "2" as never } }, m)).toThrow();
    expect(() => apply(funded(), { type: "deposit", sym: "BTC" as never, amount: 1 }, m)).toThrow();
    expect(() => apply(funded(), { type: "transfer" } as never, m)).toThrow();
  });
});

describe("shorts (mirror rule, off by default)", () => {
  const short = (over: Partial<e.Proposal> = {}): e.Proposal => ({ mint: "AAA", action: "short", side: "short", strategy: "rebound", entry: 100, stop: 110, take: 70, sizeUsd: 500, confidence: 0.8, codes: [], against: ["ordinary"], ...over });
  const openShort = (price = 100) => e.runCycle({ ...funded(), limits: e.REBOUND_LIMITS }, 1, "rules", [short()], market({ AAA: { price } }));

  test("opens a short at the bid and profits as the price falls", () => {
    const s = openShort();
    const [p] = s.positions;
    expect(p.side).toBe("short");
    expect(e.isShort(p)).toBe(true);
    expect(p.entry).toBeCloseTo(99.9); // sold at the bid to open
    // worth more when the price falls than when it rises
    expect(e.equity(s, market({ AAA: { price: 90 } }))).toBeGreaterThan(e.equity(s, market({ AAA: { price: 110 } })));
    expect(e.closePosition(s, p.id, market({ AAA: { price: 90 } }), "take").closed[0].pnl).toBeGreaterThan(0);
    expect(e.closePosition(s, p.id, market({ AAA: { price: 110 } }), "stop").closed[0].pnl).toBeLessThan(0);
  });

  test("a short's stop is above entry and its target below", () => {
    const [p] = openShort().positions;
    expect(p.stop).toBeGreaterThan(p.entry);
    expect(p.take).toBeLessThan(p.entry);
  });

  test("a normal buy is still a long, never a short", () => {
    expect(e.isShort(open().positions[0])).toBe(false);
  });
});
