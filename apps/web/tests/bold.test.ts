import { describe, expect, test } from "vitest";
import { checkTail } from "@/lib/client/market";
import { apply } from "@/lib/terminal/actions";
import { ruleProposals } from "@/lib/terminal/analyst";
import * as e from "@/lib/terminal/engine";
import { features, funded, market, NOW, pair, buy } from "./helpers";

const HOUR = 3_600_000;
const run = (s: e.State, list: e.Proposal[], m: e.Market) => e.runCycle(s, 1, "rules", list, m);
describe("bold style", () => {
  test("buys from 62 points; the careful style waits for 72", () => {
    const c = { pair: pair("AAA"), f: features({ score: 65 }), spreadPct: 0.1, held: false };
    expect(ruleProposals([c], 1e4, e.BOLD_LIMITS)[0].action).toBe("buy");
    expect(ruleProposals([c], 1e4, e.DEFAULT_LIMITS)[0].action).toBe("hold");
  });
  test("keeps the loss per trade and in total", () => {
    for (const k of ["riskPct", "maxOpenRiskPct", "maxSlippagePct", "minLiquidityUsd", "maxDailyLossUsd"] as const) expect(e.BOLD_LIMITS[k]).toBe(e.DEFAULT_LIMITS[k]);
  });
  test("the style moves the daily number of trades only when the person has not set their own", () => {
    expect(e.styled(e.DEFAULT_LIMITS, true)).toEqual(e.BOLD_LIMITS);
    expect(e.styled(e.BOLD_LIMITS, false)).toEqual(e.DEFAULT_LIMITS);
    expect(e.styled({ ...e.DEFAULT_LIMITS, maxTradesPerDay: 3 }, true).maxTradesPerDay).toBe(3);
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
