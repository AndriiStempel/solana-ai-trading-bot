import { describe, expect, test } from "vitest";
import { apply } from "@/lib/terminal/actions";
import { ruleProposals, shortlist } from "@/lib/terminal/analyst";
import * as e from "@/lib/terminal/engine";
import { summary } from "@/lib/terminal/overview";
import { scanSize, signals, watchlist } from "@/lib/terminal/scan";
import { features, funded, market, NOW, pair } from "./helpers";

const MIN = 60_000;
const limits = (over: Partial<e.Limits> = {}): e.Limits => ({ ...e.SCAN_LIMITS, ...over });
const account = (usd: number, over: Partial<e.Limits> = {}): e.State => ({ ...funded(usd), limits: limits(over) });
const propose = (mint: string, l: e.Limits, price = 100) => ruleProposals([{ pair: pair(mint, { price }), f: features(), spreadPct: 0.1, held: false }], 1e4, l);
const open = (s: e.State, mint = "AAA", m = market({ [mint]: { price: 100 } }), cycle = s.lastCycle + 0.0001) => e.runCycle(s, cycle, "rules", propose(mint, s.limits), m);

describe("scanner", () => {
  test("a signal needs volume, trend and momentum together", () => {
    expect(signals(features())).toBe(true);
    for (const bad of [{ volume: 0.5 }, { score: 59 }, { regime: "down" as const }, { momentum: -0.1 }, { rsi: 80 }]) expect(signals(features(bad))).toBe(false);
    const c = (mint: string, f = features()) => ({ pair: pair(mint), f, spreadPct: 0.1, held: false });
    expect(shortlist([c("A"), c("B", features({ volume: 0.1 }))], limits()).map((x) => x.pair.mint)).toEqual(["A"]);
  });
  test("size, target and stop come from the settings", () => {
    const s = open(account(5_000, { positionPct: 20, takePct: 7, stopPct: 3 }));
    expect(s.positions).toHaveLength(1);
    expect(s.positions[0].cost).toBeCloseTo(1_000.01, 6);
    expect(s.positions[0].take).toBeCloseTo(107, 9);
    expect(s.positions[0].stop).toBeCloseTo(97, 9);
    expect(s.decisions[0].outcome).toBe("opened");
  });
  test("a full-size share fits the cash, and no trade is made from leftovers", () => {
    const s = open(account(500, { positionPct: 100 }));
    expect(s.positions).toHaveLength(1);
    expect(s.vault!.USDC).toBeGreaterThanOrEqual(0);
    const next = open(s, "BBB", market({ AAA: { price: 100 }, BBB: { price: 100 } }));
    expect(next.positions).toHaveLength(1);
    expect(next.decisions[0].checks.find((c) => c.id === "cash")!.ok).toBe(false);
    expect(scanSize({ positionPct: 10, maxTradeUsd: 50 }, 1_000, 1_000)).toBe(50);
  });
  test("closes at the target or the stop at the market price, up or down, and does not trail", () => {
    const s = open(account(5_000));
    const at = (price: number) => market({ AAA: { price } }, NOW + MIN);
    expect(e.manage(e.manage(s, at(103.5)), at(99)).positions).toHaveLength(1);
    const won = e.manage(s, at(104.2)).closed[0];
    expect([won.reason, won.exitQuoted]).toEqual(["take", 104.2]);
    expect(won.pnl).toBeGreaterThan(0);
    const lost = e.manage(s, at(96)).closed[0];
    expect([lost.reason, lost.exitQuoted]).toEqual(["stop", 96]);
    expect(lost.pnl).toBeLessThan(0);
  });
  test("a stale price closes nothing and opens nothing", () => {
    const old = market({ AAA: { price: 50, at: NOW - 10 * MIN } });
    expect(e.manage(open(account(5_000)), old).positions).toHaveLength(1);
    expect(open(account(5_000), "AAA", old).decisions[0].outcome).toBe("blocked");
  });
  test("a pair rests for 15 minutes after a trade, and a target below the costs is refused", () => {
    const s = e.closeAll(open(account(5_000)), market({ AAA: { price: 101 } }), "manual");
    expect(open(s).decisions[0].checks.filter((c) => !c.ok).map((c) => c.id)).toEqual(["cooldown"]);
    expect(open(s, "AAA", market({ AAA: { price: 100 } }, NOW + 16 * MIN)).positions).toHaveLength(1);
    expect(open(account(5_000, { takePct: 0.5 }), "AAA", market({ AAA: { price: 100, cost: 0.004 } })).decisions[0].checks.filter((c) => !c.ok).map((c) => c.id)).toEqual(["cover"]);
  });
  test("the round starts with SOL and the known coins and leaves out blocked ones and stocks", () => {
    const SOL = "So11111111111111111111111111111111111111112";
    const list = watchlist([pair("X", { vol24h: 9e9 }), pair("Bad", { block: "issuer", vol24h: 9e9 }), pair("Stock", { kind: "stock", vol24h: 9e9 }), pair("Y"), pair("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"), pair(SOL)]);
    expect(list.map((p) => p.mint)).toEqual([SOL, "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "X", "Y"]);
  });
});

describe("account figures", () => {
  test("total is closed plus open trades, and the win rate counts every closed trade", () => {
    let s = account(10_000);
    const prices = { AAA: { price: 100 }, BBB: { price: 100 }, CCC: { price: 100 } };
    for (const mint of ["AAA", "BBB", "CCC"]) s = open(s, mint, market(prices));
    const m = market({ AAA: { price: 105 }, BBB: { price: 97 }, CCC: { price: 101 } }, NOW + MIN);
    s = e.manage(s, m);
    const a = summary(s, m);
    expect([a.won, a.lost, a.closed, a.positions, a.winRate]).toEqual([1, 1, 2, 1, 0.5]);
    expect(a.realized).toBeCloseTo(s.closed.reduce((x, c) => x + c.pnl, 0), 9);
    expect(a.total).toBeCloseTo(a.realized + a.open, 9);
    expect(a.value).toBeCloseTo(10_000 + a.total, 9);
    expect(a.other).toBeCloseTo(0, 9);
  });
  test("a deposit is not a profit, and the tally survives when old trades are dropped", () => {
    const m = market({ AAA: { price: 105 } }, NOW + MIN);
    const s = apply(e.manage(open(account(5_000)), m), { type: "deposit", sym: "USDC", amount: 1_000 }, m);
    const a = summary(s, m);
    expect(a.total).toBeCloseTo(a.realized, 9);
    expect(summary({ ...s, closed: [] }, m)).toEqual(a);
    const { tally: _, ...old } = s;
    expect(e.restore(old)!.tally).toEqual(s.tally);
  });
  test("SOL in the account is shown apart from trades", () => {
    const s = apply(account(1_000), { type: "deposit", sym: "SOL", amount: 2 }, market({}));
    const a = summary(s, { ...market({}), solPrice: 90 });
    expect([a.realized, a.open]).toEqual([0, 0]);
    expect(a.other).toBeCloseTo(-20, 9);
  });
});
