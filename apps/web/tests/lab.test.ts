import { describe, expect, test } from "vitest";
import { exitReason, Lab, LAB, labValue, sixChecks, type Held, type SOURCES } from "@/lib/market/lab";
import type { JupToken } from "@/lib/market/jupiter";
import { readReport, type RugReport, type Safety } from "@/lib/market/rugcheck";

const NOW = Date.UTC(2026, 11, 28, 16);
const good: Safety = { locked: 1, mintOff: true, top10: 0.15, tax: 0, linked: 0.02 };
const token = (more: Partial<JupToken> = {}): JupToken => ({ id: "AAA", name: "A", symbol: "AAA", decimals: 6, usdPrice: 1, liquidity: 50_000, firstPool: { createdAt: new Date(NOW - 3_600_000).toISOString() }, audit: { devBalancePercentage: 2 }, stats5m: { numBuys: 30, numSells: 10, priceChange: 3, buyVolume: 900, sellVolume: 300 }, ...more });

describe("six checks", () => {
  test("all six must pass, and the failed one is named", () => {
    expect(sixChecks(good, 0.01, 50_000)).toBeNull();
    const cases: [Partial<Safety>, number | null, number | null, string][] = [
      [{ locked: 0.94 }, 0.01, 50_000, "lp"], [{ mintOff: false }, 0.01, 50_000, "mint"], [{ top10: 0.2 }, 0.01, 50_000, "top10"], [{ tax: 0.05 }, 0.01, 50_000, "sell"], [{}, 0.06, 50_000, "sell"], [{}, 0.01, 20_000, "liq"], [{ linked: 0.15 }, 0.01, 50_000, "bundle"],
    ];
    for (const [x, sell, liq, name] of cases) expect(sixChecks({ ...good, ...x }, sell, liq)).toBe(name);
  });
  test("an unknown value counts as failed", () => {
    for (const [k, name] of [["locked", "lp"], ["mintOff", "mint"], ["top10", "top10"], ["tax", "sell"], ["linked", "bundle"]] as const) expect(sixChecks({ ...good, [k]: null }, 0.01, 50_000)).toBe(name);
    expect(sixChecks(good, null, 50_000)).toBe("sell");
    expect(sixChecks(good, 0.01, null)).toBe("liq");
    expect(readReport({})).toEqual({ locked: null, mintOff: null, top10: null, tax: null, linked: null });
  });
  test("the report is read by its deepest pool, without pools and lockers among the holders", () => {
    const r: RugReport = {
      mintAuthority: null, token: { supply: 1_000 }, transferFee: { pct: 0 }, graphInsidersDetected: 9, insiderNetworks: [{ currentHolding: 50 }, { currentHolding: 30 }], knownAccounts: { pool: { type: "AMM" }, lock: { type: "LOCKER" }, dev: { type: "CREATOR" } },
      markets: [{ lp: { lpLockedPct: 0, quoteUSD: 5, baseUSD: 5 } }, { lp: { lpLockedPct: 100, quoteUSD: 9_000, baseUSD: 9_000 } }],
      topHolders: [{ address: "a", owner: "pool", pct: 40 }, { address: "lock", owner: "x", pct: 10 }, { address: "b", owner: "dev", pct: 6 }, { address: "c", owner: "c", pct: 4 }],
    };
    expect(readReport(r)).toEqual({ locked: 1, mintOff: true, top10: 0.1, tax: 0, linked: 0.08 });
    expect(readReport({ ...r, rugged: true }).locked).toBe(0);
    expect(readReport({ ...r, mintAuthority: "someone" }).mintOff).toBe(false);
  });
});

test("exits: stop, target, fall from the high, a selling creator, a fading move", () => {
  const p: Held = { mint: "AAA", sym: "AAA", decimals: 6, units: 100, cost: 100, entry: 1, high: 1, price: 1, at: NOW, liq: 50_000, openedAt: NOW, dev: 2 };
  expect(exitReason(p, 0.8)).toBe("stop");
  expect(exitReason({ ...p, high: 1.35 }, 1.4)).toBe("take");
  expect(exitReason({ ...p, high: 1.3 }, 1.17)).toBe("trail");
  expect(exitReason({ ...p, high: 1.3 }, 1.18)).toBeNull();
  expect(exitReason(p, 1, token({ audit: { devBalancePercentage: 1 } }))).toBe("creator");
  expect(exitReason(p, 1, token({ stats5m: { priceChange: -1, buyVolume: 1, sellVolume: 2 } }))).toBe("fading");
  expect(exitReason(p, 1, token())).toBeNull();
});

describe("the account", () => {
  const make = (over: Partial<typeof SOURCES> = {}, t = token()) => {
    const box = new Map<string, string>();
    const src = { young: async () => [t], safety: async () => good, depth: async (p: { price: number }) => ({ t: NOW, mid: p.price, asks: [{ usd: 100, price: p.price * 1.01 }], bids: [{ usd: 100, price: p.price * 0.99 }] }), prices: async () => ({ AAA: 1 }), tokens: async () => [t], ...over } as typeof SOURCES;
    const storage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    const open = () => new Lab(() => {}, src, storage);
    const lab = open();
    lab.start(NOW);
    return { lab, open };
  };
  test("buys a tenth, survives a reload and pays both sides of the trade", async () => {
    const { lab, open } = make();
    await lab.scan(NOW);
    expect(lab.state!.open).toHaveLength(1);
    expect(lab.state!.open[0].cost).toBeCloseTo(100.01);
    expect(labValue(lab.state!)).toBeLessThan(LAB.start);
    const again = open();
    expect(again.state).toEqual(lab.state);
    await again.sellNow("AAA");
    expect(again.state!.open).toHaveLength(0);
    expect(again.state!.closed[0].pnl).toBeCloseTo(100 * (0.99 / 1.01) - 100 - 0.02, 5);
    expect(again.state!.cash).toBeCloseTo(LAB.start + again.state!.closed[0].pnl);
  });
  test.each([
    ["a source that fails", { safety: async () => Promise.reject(new Error("429")) }, token(), "source"], ["no sell quote", { depth: async () => ({ t: NOW, mid: 1, asks: [{ usd: 100, price: 1 }], bids: [] }) }, token(), "sell"],
    ["a quiet coin", {}, token({ stats5m: { numBuys: 10, numSells: 9, priceChange: 3 } }), "quiet"], ["a falling coin", {}, token({ stats5m: { numBuys: 30, numSells: 9, priceChange: -1 } }), "falling"],
  ] as const)("%s is not bought", async (_, over, t, why) => {
    const { lab } = make(over as Partial<typeof SOURCES>, t);
    await lab.scan(NOW);
    expect(lab.state!.open).toHaveLength(0);
    expect(lab.state!.notes[0].skip).toBe(why);
  });
  test("too young, too old and too thin coins are not even checked", async () => {
    for (const t of [token({ firstPool: { createdAt: new Date(NOW - 60_000).toISOString() } }), token({ firstPool: { createdAt: new Date(NOW - 25 * 3_600_000).toISOString() } }), token({ firstPool: null }), token({ liquidity: 19_000 })]) {
      const { lab } = make({}, t);
      await lab.scan(NOW);
      expect(lab.state!.checked).toBe(0);
    }
  });
  test("a coin whose price vanished for half an hour is a full loss; pausing does not switch off exits", async () => {
    const { lab } = make({ prices: async () => ({}) });
    await lab.scan(NOW);
    lab.pause();
    await lab.watch(NOW + 60_000);
    expect(lab.state!.open).toHaveLength(1);
    /* A laptop that slept for an hour proves nothing about the coin. */
    await lab.watch(NOW + 61 * 60_000);
    expect(lab.state!.open).toHaveLength(1);
    for (let i = 1; i <= 30; i++) await lab.watch(NOW + (61 + i) * 60_000);
    expect(lab.state!.closed[0]).toMatchObject({ reason: "gone", exit: 0 });
    expect(lab.state!.closed[0].pnl).toBeCloseTo(-100.01);
  });
});
