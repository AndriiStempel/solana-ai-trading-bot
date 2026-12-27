import { describe, expect, it } from "vitest";
import { checkProposal, parseProposal, validLimits, type Proposal, type RiskContext } from "@/lib/risk";
import { DEFAULT_LIMITS } from "@/lib/demo/engine";
import { parseAmount } from "@/lib/tokens";
import { candles, ema, priceAt, rsi } from "@/lib/market";

const KNOWN = ["JUP", "JTO", "PYTH"];
const buy: Proposal = { action: "buy", token: "JUP", size_usd: 100, confidence: 0.8, reason: "x" };
const ctx: RiskContext = { now: 1, permissionUntil: 2, spentTodayUsd: 0, availableUsd: 1000, slippageBps: 10, oracleDeviationBps: 5 };
const failed = (p: Partial<Proposal>, c: Partial<RiskContext> = {}) =>
  checkProposal({ ...buy, ...p }, DEFAULT_LIMITS, { ...ctx, ...c }).filter((x) => !x.ok).map((x) => x.id);

describe("ризик-модуль", () => {
  it("пропускає угоду в межах лімітів", () => expect(failed({})).toEqual([]));
  it.each([
    ["size", { size_usd: 251 }, {}],
    ["daily", {}, { spentTodayUsd: 501 }],
    ["slippage", {}, { slippageBps: 51 }],
    ["oracle", {}, { oracleDeviationBps: -51 }],
    ["expiry", {}, { now: 2 }],
    ["balance", {}, { availableUsd: 50 }],
    ["confidence", { confidence: 0.5 }, {}],
    ["token", { token: "SOL" as const }, {}],
  ])("блокує: %s", (id, p, c) => expect(failed(p, c)).toEqual([id]));
  it("вичерпаний денний ліміт не блокує stop-loss", () =>
    expect(failed({ action: "sell", size_usd: 400, confidence: 0 }, { spentTodayUsd: 600, automatic: true })).toEqual([]));
});

describe("відповідь моделі", () => {
  it("приймає правильний JSON", () => expect(parseProposal(JSON.stringify(buy), KNOWN)).toEqual(buy));
  it.each([
    "", "купуй JUP", "null", "[]", '{"action":"buy"',
    JSON.stringify({ ...buy, action: "transfer" }),
    JSON.stringify({ ...buy, token: "SCAM" }),
    JSON.stringify({ ...buy, size_usd: "100" }),
    JSON.stringify({ ...buy, size_usd: -1 }),
    JSON.stringify({ ...buy, size_usd: 0 }),
    JSON.stringify({ ...buy, confidence: 7 }),
  ])("відкидає %s", (raw) => expect(parseProposal(raw, KNOWN)).toBeNull());
});

describe("ліміти та суми", () => {
  it("перевіряє діапазони", () => {
    expect(validLimits(DEFAULT_LIMITS)).toBe(true);
    expect(validLimits({ ...DEFAULT_LIMITS, maxTradeUsd: 700 })).toBe(false);
    expect(validLimits({ ...DEFAULT_LIMITS, tokens: [] })).toBe(false);
    expect(validLimits({ ...DEFAULT_LIMITS, maxSlippageBps: NaN })).toBe(false);
  });
  it.each([["1,5", 1_500_000], ["1 234.56", 1_234_560_000], ["0", null], ["-1", null], ["1e3", null], ["", null], ["0.0000001", null]])(
    "читає «%s»", (text, units) => expect(parseAmount("USDC", text)).toBe(units));
});

describe("ринок", () => {
  const now = Date.UTC(2026, 11, 27, 12, 7);
  it("ціна відтворювана, свічки узгоджені", () => {
    expect(priceAt("SOL", now)).toBe(priceAt("SOL", now));
    const cs = candles("JUP", "1h", 100, now);
    expect(cs.at(-1)!.c).toBe(priceAt("JUP", now));
    cs.forEach((c, i) => {
      expect(c.h).toBeGreaterThanOrEqual(Math.max(c.o, c.c));
      expect(c.l).toBeLessThanOrEqual(Math.min(c.o, c.c));
      if (i) expect(c.o).toBeCloseTo(cs[i - 1].c, 12);
    });
  });
  it("EMA і RSI", () => {
    expect(ema([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
    const r = rsi(Array.from({ length: 30 }, (_, i) => i));
    expect(r[13]).toBeNull();
    expect(r[14]).toBe(100);
  });
});
