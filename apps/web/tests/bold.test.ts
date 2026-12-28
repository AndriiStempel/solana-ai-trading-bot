import { ownDays } from "../lib/terminal/experiment";
import { describe, expect, test } from "vitest";
import { checkTail } from "@/lib/client/market";
import { apply } from "@/lib/terminal/actions";
import { ruleProposals } from "@/lib/terminal/analyst";
import * as e from "@/lib/terminal/engine";
import { analyse, type Features } from "@/lib/terminal/signals";
import { features, funded, market, NOW, pair, buy, walk } from "./helpers";

const HOUR = 3_600_000;
const run = (s: e.State, list: e.Proposal[], m: e.Market) => e.runCycle(s, 1, "rules", list, m);
describe("trading styles", () => {
  const c = (over: Partial<Features>) => ({ pair: pair("AAA"), f: features(over), spreadPct: 0.1, held: false });
  test("bold buys from 62 points, careful from 72", () => {
    expect(ruleProposals([c({ score: 65 })], 1e4, e.BOLD_LIMITS)[0].action).toBe("buy");
    expect(ruleProposals([c({ score: 65 })], 1e4, e.DEFAULT_LIMITS)[0].action).toBe("hold");
  });
  test("a change of style moves only the limits the person has not set", () => {
    for (const a of Object.values(e.PRESET)) for (const b of Object.values(e.PRESET)) expect(e.styled(a, b.style)).toEqual(b);
    expect(e.styled({ ...e.DEFAULT_LIMITS, maxTradesPerDay: 3 }, "bold").maxTradesPerDay).toBe(3);
    for (const p of Object.values(e.PRESET)) expect(e.validLimits(p) && p.maxOpenRiskPct === 5).toBe(true);
  });
  test("an account saved with the earlier switch keeps its style", () => {
    const { style: _, ...old } = e.BOLD_LIMITS;
    expect(e.restore({ ...funded(), limits: { ...old, bold: true } })!.limits).toEqual(e.BOLD_LIMITS);
  });
  test("rebound buys a sharp fall of a cheap coin on the hour, whatever the trend", () => {
    const act = (over: Partial<Features>, spreadPct = 0.1) => ruleProposals([{ ...c({ score: 10, regime: "down", drop: -3.2, hour: true, ...over }), spreadPct }], 1e4, e.REBOUND_LIMITS)[0].action;
    expect(act({})).toBe("buy");
    expect([act({ drop: -2.9 }), act({ drop: null, score: 99 }), act({ hour: false }), act({}, 0.5)]).toEqual(["hold", "hold", "hold", "hold"]);
  });
  test("a rebound trade passes the checks while SOL falls, risks about 1% and is not sold on a weak trend or trailed", () => {
    const f = features({ score: 10, regime: "down", drop: -4, hour: true });
    const at = (price: number, now = NOW) => market({ AAA: { price, features: f } }, now, "down");
    const [p] = ruleProposals([{ pair: pair("AAA", { price: 100 }), f, spreadPct: 0.1, held: false }], 1e4, e.REBOUND_LIMITS);
    let s = run({ ...funded(10_000), limits: e.REBOUND_LIMITS }, [p], at(100));
    expect(s.positions).toHaveLength(1);
    expect(e.openRisk(s)).toBeGreaterThan(80);
    expect(e.openRisk(s)).toBeLessThan(105);
    s = e.runCycle(s, 2, "rules", [], at(97), undefined);
    s = e.manage(e.manage(s, at(115)), at(104));
    expect(s.positions).toHaveLength(1);
    expect(e.manage(s, at(104, NOW + 24 * HOUR)).closed[0].reason).toBe("time");
    expect(e.manage(s, at(89)).closed[0].reason).toBe("stop");
  });
  test("the fall is measured in usual deviations and never from later candles", () => {
    const bars = walk(420);
    const all = analyse(bars);
    expect(all[383]!.drop).toBeNull();
    const steps = Array.from({ length: 96 }, (_, k) => Math.log(bars[400 - 4 * k].c / bars[396 - 4 * k].c));
    const mean = steps.reduce((a, b) => a + b) / 96;
    const sd = Math.sqrt(steps.reduce((a, b) => a + (b - mean) ** 2, 0) / 96);
    expect(all[400]!.drop).toBeCloseTo(Math.log(bars[400].c / bars[384].c) / (sd * 2), 6);
    expect(analyse(bars.slice(0, 401))[400]).toEqual(all[400]);
    expect([399, 403].map((i) => all[i]!.hour)).toEqual([true, true]);
  });
});

describe("a bad trade makes room", () => {
  const f = features({ drop: -4, hour: true });
  const names = ["A", "B", "C", "D", "E"];
  const at = (prices: Record<string, number>, now: number) => market(Object.fromEntries(Object.entries({ A: 100, B: 100, C: 100, D: 100, E: 100, NEW: 100, ...prices }).map(([k, price]) => [k, { price, features: f, kind: k === "NEW" ? "meme" : "defi" }])), now, "down");
  const want = (mint: string) => buy(mint, { strategy: "rebound", stop: 90, take: 130, sizeUsd: 1_000 });
  const full = run({ ...funded(10_000), limits: { ...e.REBOUND_LIMITS, riskPct: 0.9 } }, names.map(want), at({}, NOW));
  const next = (prices: Record<string, number>, hours: number, list = [want("NEW")]) => e.runCycle(full, 1 + hours * 4, "rules", list, at(prices, NOW + hours * HOUR));
  test("the worst one goes when a new signal finds no slot", () => {
    expect(full.positions).toHaveLength(5);
    const s = next({ B: 95, C: 93 }, 4);
    expect(s.closed.map((c) => [c.mint, c.reason])).toEqual([["C", "swap"]]);
    expect(s.positions.map((p) => p.mint)).toContain("NEW");
    expect(s.positions).toHaveLength(5);
  });
  test("nothing is closed for a small loss, too early or without a signal", () => {
    expect(next({ C: 97 }, 4).closed).toHaveLength(0);
    expect(next({ C: 93 }, 2).closed).toHaveLength(0);
    expect(next({ C: 93 }, 4, []).closed).toHaveLength(0);
  });
  test("nothing is closed when the new trade would fail another check", () => {
    const s = next({ C: 93 }, 4, [buy("NEW", { strategy: "rebound", stop: 80, take: 101 })]);
    expect(s.closed).toHaveLength(0);
  });
});

describe("a coin without a price", () => {
  const s = run(funded(), [buy("AAA")], market({ AAA: { price: 100 } }));
  test("is not sold at the price it was bought for", () => {
    expect(s.positions).toHaveLength(1);
    const none = market({});
    expect(e.closePosition(s, s.positions[0].id, none, "manual").positions).toHaveLength(1);
    expect(() => apply(s, { type: "close", id: s.positions[0].id }, none)).toThrow("price");
  });
  test("still leaves the vault when the owner withdraws everything", () => {
    const out = e.withdrawAll(s, true, market({}));
    expect(out.positions).toHaveLength(0);
    expect(Object.values(out.wallet.tokens)[0].units).toBeCloseTo(s.positions[0].units);
  });
  test("a stop touched in the candle that was open on return is honoured", () => {
    const p = s.positions[0];
    const m = market({ AAA: { price: 100 } });
    const c = (l: number, h: number) => () => ({ t: 0, o: 100, h, l, c: 100, v: 1 });
    const hit = checkTail(s, m, [p], c(p.stop - 1, p.take + 1));
    expect(hit.closed[0].reason).toBe("stop");
    expect(hit.closed[0].exit).toBeLessThanOrEqual(p.stop);
    expect(checkTail(s, m, [p], c(p.stop + 0.1, p.take - 0.1)).positions).toHaveLength(1);
  });
});

test("old points of the account become hourly, the first one stays", () => {
  const points = Array.from({ length: 5 * 24 * 12 }, (_, i) => ({ t: NOW - 5 * 24 * HOUR + i * 300_000, value: i, net: 0 }));
  const thin = e.thin(points, NOW);
  expect(thin[0]).toBe(points[0]);
  expect(thin.filter((p) => NOW - p.t <= 48 * HOUR)).toHaveLength(48 * 12);
  expect(thin.length).toBeLessThan(48 * 12 + 75);
});
test("starting over keeps the limits", () => {
  expect(apply({ ...funded(), limits: e.BOLD_LIMITS }, { type: "reset" }, market({})).limits).toEqual(e.BOLD_LIMITS);
});

describe("days of an own account", () => {
  const at = (d: number, h: number) => Date.UTC(2026, 11, d, h);
  test("each day compares with the close before it, and a deposit is no gain", () => {
    const days = ownDays([{ t: at(28, 10), value: 1_000, net: 1_000 }, { t: at(28, 20), value: 1_010, net: 1_000 }, { t: at(29, 5), value: 2_010, net: 2_000 }, { t: at(29, 9), value: 1_909.5, net: 2_000 }]);
    expect(days.map((d) => new Date(d.t).getUTCDate())).toEqual([28, 29]);
    expect(days[0].share).toBeCloseTo(0.01);
    expect(days[1].share).toBeCloseTo(-0.05);
  });
  test("an account that never started has no days", () => expect(ownDays([])).toEqual([]));
});
