import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { near } from "../components/book";
import { readGlobal, readManifest, readOpenBook, readPhoenix, type Order } from "../lib/market/books";

/* Real accounts from mainnet, saved on 29 December 2026, with the figures that the exchanges' own libraries read from the same bytes. */
type Case = { data: string[]; slot: number; bidUsd: number; askSize: number; orders: [number, number]; deposits: number; bids: number; asks: number; bestBid: number; bestAsk: number };
const saved = JSON.parse(gunzipSync(readFileSync("tests/fixtures/books.json.gz")).toString()) as Record<"manifest" | "phoenix" | "openbook", Case>;
const bytes = (c: Case) => c.data.map((x) => new Uint8Array(Buffer.from(x, "base64")));
const usd = (os: Order[]) => os.reduce((a, o) => a + o.price * o.size, 0);
const size = (os: Order[]) => os.reduce((a, o) => a + o.size, 0);
const falling = (os: Order[]) => os.every((o, i) => !i || os[i - 1].price >= o.price);

describe("order books from the chain", () => {
  test("Phoenix matches its library and drops expired orders", () => {
    const c = saved.phoenix;
    const [d] = bytes(c);
    const b = readPhoenix(d, 1, 1);
    expect(usd(b.bids)).toBeCloseTo(c.bidUsd, 6);
    expect(size(b.asks)).toBeCloseTo(c.askSize, 6);
    expect([b.bids[0].price, b.asks[0].price]).toEqual([expect.closeTo(c.bestBid, 9), expect.closeTo(c.bestAsk, 9)]);
    expect(falling(b.bids) && falling([...b.asks].reverse())).toBe(true);
  });
  test("Manifest matches its library when every trader has the money", () => {
    const c = saved.manifest;
    const [m, base, quote] = bytes(c);
    expect([...readGlobal(quote).values()].reduce((a, x) => a + x, 0)).toBeCloseTo(c.deposits, 0);
    const rich = new Map([...readGlobal(base).keys(), ...readGlobal(quote).keys()].map((k) => [k, 1e30]));
    const b = readManifest(m, c.slot, { base: rich, quote: rich });
    expect([b.bids.length, b.asks.length]).toEqual(c.orders);
    expect(usd(b.bids) / c.bidUsd).toBeCloseTo(1, 9);
    expect(size(b.asks) / c.askSize).toBeCloseTo(1, 9);
  });
  test("Manifest orders count only as far as their trader's deposit goes", () => {
    const c = saved.manifest;
    const [m, base, quote] = bytes(c);
    const real = readManifest(m, c.slot, { base: readGlobal(base), quote: readGlobal(quote) });
    expect(usd(real.bids)).toBeLessThan(c.bidUsd);
    expect(usd(readManifest(m, c.slot).bids)).toBeLessThan(c.bidUsd / 5);
    expect(usd(real.bids)).toBeGreaterThan(100);
    expect(real.asks[0].price).toBeGreaterThan(real.bids[0].price * 0.99);
  });
  test("OpenBook matches its library", () => {
    const c = saved.openbook;
    const [m, bids, asks] = bytes(c);
    const b = readOpenBook(m, bids, asks, 1);
    expect([b.bids.length, b.asks.length]).toEqual([c.bids, c.asks]);
    expect(usd(b.bids)).toBeCloseTo(c.bidUsd, 6);
    expect(size(b.asks)).toBeCloseTo(c.askSize, 6);
  });
  test("a tree that points at itself ends in an error, not in an endless loop", () => {
    const [m, bids, asks] = bytes(saved.openbook);
    const bad = bids.slice();
    const v = new DataView(bad.buffer);
    const root = v.getUint32(8, true);
    bad[840 + 88 * root] = 1;
    v.setUint32(840 + 88 * root + 24, root, true);
    v.setUint32(840 + 88 * root + 28, root, true);
    expect(() => readOpenBook(m, bad, asks, 1)).toThrow("damaged tree");
  });
  test("only orders near the price are shown, equal ones of one exchange together", () => {
    const at = (price: number, venue: "Phoenix" | "Manifest") => ({ price, size: 1, venue });
    const got = near([at(100, "Manifest"), at(100, "Manifest"), at(100, "Phoenix"), at(94, "Phoenix"), at(1, "Manifest")], 100, String);
    expect(got.map((x) => [x.venue, x.usd])).toEqual([["Manifest", 200], ["Phoenix", 100]]);
  });
});
