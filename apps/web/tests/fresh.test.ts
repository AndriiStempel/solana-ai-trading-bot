import { expect, test } from "vitest";
import { merge, outcome, SETTLED_MS, signs } from "@/lib/market/fresh";
import type { JupToken } from "@/lib/market/jupiter";

const NOW = Date.UTC(2026, 11, 28, 16);
const coin = (id: string, more: Partial<JupToken> = {}): JupToken => ({ id, name: id, symbol: id, decimals: 6, usdPrice: 1, liquidity: 200_000, firstPool: { createdAt: new Date(NOW).toISOString() }, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, devMints: 1 }, ...more });

test("signs of a scam are named, and an unknown authority counts as a live one", () => {
  expect(signs(coin("A"))).toEqual([]);
  expect(signs(coin("A", { audit: null, liquidity: null }))).toEqual(["mint", "freeze", "thin"]);
  expect(signs(coin("A", { audit: { isSus: true, mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 61, devMints: 16_054, devBalancePercentage: 34 } }))).toEqual(["flagged", "holders", "serial", "creator"]);
});
test("a coin keeps its first price, and one that vanished from the source keeps its last", () => {
  let c = merge([], [coin("A"), coin("B")], NOW);
  c = merge(c, [coin("A", { usdPrice: 0.4 }), coin("B", { usdPrice: null })], NOW + SETTLED_MS);
  expect(c.map((x) => [x.first!.v, x.last!.v])).toEqual([[1, 0.4], [1, 1]]);
  expect(outcome(c, NOW + SETTLED_MS - 1).seen).toBe(0);
  expect(outcome(c, NOW + SETTLED_MS)).toEqual({ seen: 2, halved: 1, doubled: 0 });
});
test("names written by strangers are cut and stripped", () => {
  const [c] = merge([], [coin("A", { symbol: "A\u202E\nBUY NOW BUY NOW", name: "x".repeat(99) })], NOW);
  expect(c.sym).toBe("ABUY NOW BUY");
  expect(c.name).toHaveLength(32);
});
test("a fixed group is followed for an hour while the newest coins keep changing", () => {
  let c = merge([], Array.from({ length: 80 }, (_, i) => coin(`A${i}`)), NOW);
  expect(c.filter((x) => x.followed)).toHaveLength(60);
  const later = NOW + SETTLED_MS;
  c = merge(c, Array.from({ length: 80 }, (_, i) => coin(`B${i}`, { firstPool: { createdAt: new Date(later).toISOString() } })), later);
  expect(c.filter((x) => x.followed && x.mint.startsWith("A"))).toHaveLength(60);
  expect(outcome(c, later).seen).toBe(60);
  c = merge(c, [coin("C0")], NOW + 61 * 60_000);
  expect(c.filter((x) => x.mint.startsWith("A"))).toHaveLength(0);
});
