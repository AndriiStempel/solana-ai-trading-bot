import { describe, expect, test } from "vitest";
import { ruleProposals, shortlist } from "@/lib/terminal/analyst";
import * as e from "@/lib/terminal/engine";
import { review, split, stress, verdict } from "@/lib/terminal/review";
import { OLD_RULES } from "@/lib/terminal/rules";
import { analyse, cheapInRange } from "@/lib/terminal/signals";
import { buy, features, funded, market, NOW, pair } from "./helpers";

const HOUR = 3_600_000;
const run = (s: e.State, ps: e.Proposal[], m: e.Market, cycle = 1) => e.runCycle(s, cycle, "rules", ps, m);
const failed = (s: e.State) => s.decisions[0].checks.filter((c) => !c.ok).map((c) => c.id);

describe("size comes from the loss", () => {
  test("one trade cannot lose more than its share at the stop, costs included", () => {
    const m = market({ AAA: { price: 100 } });
    const s = run({ ...funded(5_000), limits: { ...e.SIX_LIMITS, maxTradeUsd: 5_000 } }, [buy("AAA", { stop: 90, take: 130, sizeUsd: 5_000 })], m);
    expect(s.positions).toHaveLength(1);
    const lost = e.closePosition(s, s.positions[0].id, market({ AAA: { price: 90 } }), "stop").closed[0].pnl;
    expect(lost).toBeLessThan(-45);
    expect(lost).toBeGreaterThanOrEqual(-50.1);
    expect(s.decisions[0].worstUsd).toBeLessThanOrEqual(50);
  });
  test("a wider stop gives a smaller trade, and the owner's cap still holds", () => {
    const size = (stop: number) => run({ ...funded(5_000), limits: { ...e.SIX_LIMITS, maxTradeUsd: 2_000 } }, [buy("AAA", { stop, take: 140, sizeUsd: 9_999 })], market({ AAA: { price: 100 } })).decisions[0].sizeUsd;
    expect(size(88)).toBeLessThan(size(94));
    expect(size(99)).toBe(2_000);
  });
  test("all open trades together stay inside the total risk", () => {
    let s: e.State = { ...funded(10_000), limits: { ...e.SIX_LIMITS, maxTradeUsd: 5_000, riskPct: 3, maxOpenRiskPct: 5, maxPerKind: 12 } };
    const m = market(Object.fromEntries(["A", "B", "C", "D"].map((k) => [k, { price: 100 }])));
    s = run(s, ["A", "B", "C", "D"].map((k) => buy(k, { stop: 88, take: 150, sizeUsd: 5_000 })), m);
    expect(e.openRisk(s)).toBeLessThanOrEqual(e.equity(s, m) * 0.05 + 1);
    expect(s.positions.length).toBeLessThan(4);
  });
});

describe("new checks", () => {
  test("a target that barely covers costs is refused", () => {
    const s = run(funded(), [buy("AAA", { stop: 99, take: 101.5 })], market({ AAA: { price: 100, cost: 0.003 } }));
    expect(failed(s)).toEqual(["edge"]);
  });
  test("a trend trade needs a trend, and nothing is bought while SOL falls", () => {
    expect(failed(run(funded(), [buy("AAA")], market({ AAA: { price: 100, features: features({ regime: "range" }) } })))).toEqual(["regime"]);
    expect(failed(run(funded(), [buy("AAA", { strategy: "range" })], market({ AAA: { price: 100 } })))).toEqual(["regime"]);
    expect(failed(run(funded(), [buy("AAA")], market({ AAA: { price: 100 } }, NOW, "down")))).toEqual(["regime"]);
  });
  test("no more than three tokens of one kind, others are still allowed", () => {
    const names = ["A", "B", "C", "D"];
    const m = market({ ...Object.fromEntries(names.map((k) => [k, { price: 100 }])), X: { price: 100, kind: "defi" } });
    const s = run(funded(), [...names, "X"].map((k) => buy(k, { sizeUsd: 100 })), m);
    expect(s.positions.map((p) => p.sym).sort()).toEqual(["A", "B", "C", "X"]);
  });
  test("up to 18 positions fit, and together they risk no more than five percent", () => {
    const names = Array.from({ length: 24 }, (_, i) => `T${i}`);
    const kinds = ["meme", "defi", "other"] as const;
    const m = market(Object.fromEntries(names.map((k, i) => [k, { price: 100, kind: kinds[i % 3] }])));
    const s = run({ ...funded(10_000), limits: e.DEFAULT_LIMITS }, names.map((k) => buy(k, { stop: 92, take: 120, sizeUsd: 1_000 })), m);
    expect(s.positions).toHaveLength(18);
    expect(e.openRisk(s)).toBeLessThanOrEqual(e.equity(s, m) * 0.05);
    expect(s.vault!.USDC).toBeGreaterThan(0);
  });
  test("the number of trades a day is limited and starts again the next day", () => {
    const m = (now: number) => market({ A: { price: 100 }, B: { price: 100 } }, now);
    const s = run({ ...funded(), limits: { ...e.SIX_LIMITS, maxTradesPerDay: 1 } }, [buy("A"), buy("B")], m(NOW));
    expect(failed(s)).toEqual(["pace"]);
    expect(run(s, [buy("B")], m(NOW + 24 * HOUR), 2).positions).toHaveLength(2);
  });
});

describe("rest after losses", () => {
  const m = (now = NOW) => market({ AAA: { price: 100 } }, now);
  test("no new trades after a fall of 4% in two days; a withdrawal is not a loss", () => {
    const s = funded(10_000);
    const at = (value: number, hours: number) => ({ ...s, equity: [{ t: NOW - hours * HOUR, value, net: s.net }] });
    expect(failed(run(at(10_500, 3), [buy("AAA")], m()))).toEqual(["drawdown"]);
    expect(run(at(10_300, 3), [buy("AAA")], m()).positions).toHaveLength(1);
    expect(run(at(10_500, 49), [buy("AAA")], m()).positions).toHaveLength(1);
    const less = e.withdraw({ ...s, equity: [{ t: NOW - HOUR, value: 10_000, net: 10_000 }] }, "USDC", 2_000, m());
    expect(e.drawdown(less, m())).toBeCloseTo(0);
  });
  test("a pair that lost twice rests for a day, a pair in profit does not", () => {
    const closed = (pnl: number[]) => pnl.map((x, i) => ({ mint: "AAA", pnl: x, closedAt: NOW - (4 + i) * HOUR }) as e.Closed);
    const s = (pnl: number[]) => ({ ...funded(), closed: closed(pnl) });
    expect(failed(run(s([-5, -5]), [buy("AAA")], m()))).toEqual(["loser"]);
    expect(run(s([-5]), [buy("AAA")], m()).positions).toHaveLength(1);
    expect(run(s([-5, 9]), [buy("AAA")], m()).positions).toHaveLength(1);
    expect(run(s([-5, -5]), [buy("AAA")], m(NOW + 21 * HOUR)).positions).toHaveLength(1);
  });
});

describe("two strategies", () => {
  const cheap = features({ regime: "range", deviation: -2.5, rsi: 28, mean: 1.05, score: 30 });
  const sideways = { ...e.SIX_LIMITS, sideways: true };
  const c = { pair: pair("AAA"), f: cheap, spreadPct: 0.1, held: false };
  test("a sideways market is bought at its lower edge with the average as the target", () => {
    expect(shortlist([c], sideways)).toHaveLength(1);
    expect(shortlist([c], sideways, OLD_RULES)).toHaveLength(0);
    expect(ruleProposals([c], 1e4, sideways)[0]).toMatchObject({ action: "buy", strategy: "range", take: 1.05 });
    for (const regime of ["up", "down"] as const) expect(cheapInRange({ ...cheap, regime })).toBe(false);
  });
  test("sideways trades are off unless switched on, for the rules and for Claude", () => {
    expect(shortlist([c], e.SIX_LIMITS)).toHaveLength(0);
    expect(ruleProposals([c], 1e4, e.SIX_LIMITS)[0].action).toBe("hold");
    const m = market({ AAA: { price: 100, features: features({ regime: "range" }) } });
    expect(failed(run(funded(), [buy("AAA", { strategy: "range" })], m))).toEqual(["regime"]);
    expect(run({ ...funded(), limits: sideways }, [buy("AAA", { strategy: "range" })], m).positions).toHaveLength(1);
    const { sideways: _, ...older } = e.SIX_LIMITS;
    expect(e.restore({ ...funded(), limits: older })!.limits.sideways).toBe(false);
  });
  test("a weak trend score does not close a sideways trade, a falling trend does", () => {
    const at = (f: object) => market({ AAA: { price: 100, features: features({ score: 10, ...f }) } });
    const s = run({ ...funded(), limits: sideways }, [buy("AAA", { strategy: "range" })], at({ regime: "range" }));
    expect(run(s, [], at({ regime: "range" }), 2).positions).toHaveLength(1);
    expect(run(s, [], at({ regime: "down" }), 2).closed[0].reason).toBe("signal");
  });
  test("a straight climb is a trend, a zigzag is a range", () => {
    const bars = (f: (i: number) => number) => Array.from({ length: 90 }, (_, i) => ({ t: i * 900_000, o: f(i), h: f(i) * 1.001, l: f(i) * 0.999, c: f(i), v: 1 }));
    expect(analyse(bars((i) => 100 + i)).at(-1)!.regime).toBe("up");
    expect(analyse(bars((i) => 300 - i)).at(-1)!.regime).toBe("down");
    expect(analyse(bars((i) => 100 + (i % 2))).at(-1)!.regime).toBe("range");
  });
});

describe("review", () => {
  const trade = (exit: number, sol: number, high = 0) => {
    const s = run(funded(), [buy("AAA", { sizeUsd: 500 })], market({ AAA: { price: 100 } }));
    const m = { ...market({ AAA: { price: exit } }, NOW + HOUR), solPrice: sol };
    const c = e.closePosition(s, s.positions[0].id, m, "signal");
    return high ? e.manage(c, market({ AAA: { price: high } }, NOW + 2 * HOUR)).closed[0] : c.closed[0];
  };
  test("the parts always add up to the result", () => {
    for (const c of [trade(97, 100), trade(105, 110), trade(100, 90)]) {
      const p = split(c);
      expect(p.costs + p.market + p.own).toBeCloseTo(c.pnl);
      expect(p.costs).toBeLessThan(0);
    }
  });
  test("names the main cause", () => {
    expect(verdict(trade(97, 95))).toBe("market");
    expect(verdict(trade(97, 100))).toBe("pick");
    expect(verdict(trade(100, 100))).toBe("costs");
    expect(verdict(trade(98, 100, 107))).toBe("early");
    expect(verdict(trade(105, 100))).toBe("won");
    expect(review([trade(97, 95), trade(105, 100)]).count).toMatchObject({ market: 1, won: 1 });
  });
  test("the journal keeps the wanted price beside the real one", () => {
    const c = trade(97, 100);
    expect([c.quoted, c.exitQuoted]).toEqual([100, 97]);
    expect(c.entry > c.quoted && c.exit < c.exitQuoted).toBe(true);
  });
});

describe("when things break", () => {
  const open = () => run(funded(), [buy("AAA")], market({ AAA: { price: 100 } }));
  test("a 20% fall costs more when it jumps over the stops, and cash is untouched", () => {
    const m = market({ AAA: { price: 100 } });
    const x = stress(open(), m);
    expect(x.gap).toBeLessThan(x.stops);
    expect(x.stops).toBeLessThan(x.before);
    expect(x.gap).toBeGreaterThan(open().vault!.USDC);
    expect(stress(funded(), m).gap).toBe(5_000);
  });
  test("prices vanish: nothing is bought or sold; on return the sale is at the real price, not at the stop", () => {
    const gone = e.manage(open(), market({}, NOW + HOUR));
    expect(gone.positions).toHaveLength(1);
    expect(run(gone, [buy("BBB")], market({}, NOW + HOUR), 2).positions).toHaveLength(1);
    const [c] = e.manage(gone, market({ AAA: { price: 80 } }, NOW + 2 * HOUR)).closed;
    expect(c.exit).toBeLessThan(80);
  });
  test("an account saved by the previous version opens with safe defaults", () => {
    const old = JSON.parse(JSON.stringify(open()));
    old.version = 3;
    delete old.limits.riskPct;
    for (const k of ["strategy", "kind", "quoted", "sol"]) delete old.positions[0][k];
    const s = e.restore(old)!;
    expect(s.limits.riskPct).toBe(e.DEFAULT_LIMITS.riskPct);
    expect(s.positions[0]).toMatchObject({ strategy: "trend", quoted: s.positions[0].entry });
    expect(e.restore({ version: 1 })).toBeNull();
    expect(e.restore(null)).toBeNull();
  });
});
