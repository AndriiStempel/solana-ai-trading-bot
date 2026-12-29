/* Finds the order books of our pairs on chain and keeps those with real orders near the price: lib/market/books.json. Run: npm run books */
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as nap } from "node:timers/promises";
import { PublicKey } from "@solana/web3.js";
import { phoenixBytes, readGlobal, readManifest, readOpenBook, readPhoenix, type Book, type Venue } from "../lib/market/books";
import { fetchPrices } from "../lib/market/jupiter";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MANIFEST = new PublicKey("MNFSTqtC93rEfYHB6hF82sKdZpUDFWkViLByLd1k1Ms");
const PROGRAMS: [Venue, string, number, number][] = [
  ["Manifest", MANIFEST.toBase58(), 16, 48],
  ["Phoenix", "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY", 48, 128],
  ["OpenBook", "opnb2LAfJYbRMAHHvqjCwQxanZn7ReEHp1k81EohpZb", 576, 608],
];
/** An order this far from the price cannot be called depth. */
const NEAR = 0.05;

let slot = 0;
async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (let i = 1; ; i++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).catch(() => null);
    const body = res?.ok ? ((await res.json()) as { result?: T; error?: unknown }) : null;
    if (body?.result !== undefined) return body.result;
    if (i === 7) throw new Error(`${method} ${res?.status} ${JSON.stringify(body?.error)}`);
    await nap(2_500 * i);
  }
}
type Raw = { data: [string, string] } | null;
async function accounts(keys: string[], length?: number): Promise<(Uint8Array | null)[]> {
  const out: (Uint8Array | null)[] = [];
  const step = length && length > 100_000 ? 5 : 20;
  for (let i = 0; i < keys.length; i += step) {
    const r = await rpc<{ context: { slot: number }; value: Raw[] }>("getMultipleAccounts", [keys.slice(i, i + step), { encoding: "base64", ...(length ? { dataSlice: { offset: 0, length } } : {}) }]);
    slot = r.context.slot;
    out.push(...r.value.map((x) => x && new Uint8Array(Buffer.from(x.data[0], "base64"))));
    await nap(400);
  }
  return out;
}

const mints = Object.keys(JSON.parse(readFileSync("lib/market/pools.json", "utf8")) as Record<string, unknown>);
const prices = await fetchPrices(mints);
const now = () => Math.floor(Date.now() / 1000);
type Found = { venue: Venue; keys: string[]; bytes?: number };
const best: Record<string, (Found & { usd: number })[]> = {};
const seen: Record<string, [number, number, number]> = {};

const judge = (mint: string, f: Found, book: Book) => {
  const p = prices[mint];
  const usd = (os: Book["bids"]) => os.filter((o) => Math.abs(o.price / p - 1) <= NEAR).reduce((a, o) => a + o.price * o.size, 0);
  const [b, a] = [usd(book.bids), usd(book.asks)];
  seen[f.venue][1] += book.bids.length || book.asks.length ? 1 : 0;
  const orders = book.bids.length + book.asks.length;
  if (b + a >= 100) seen[f.venue][2]++;
  /* Manifest has hundreds of empty markets. Of the other two every pair's busiest market stays, so that the site sees it come alive. */
  else if (f.venue === "Manifest" || !orders) return;
  (best[mint] ??= []).push({ ...f, usd: Math.round(a + b) + orders / 1e6 });
};

for (const [venue, program, base, quote] of PROGRAMS) {
  const all = await rpc<{ pubkey: string; account: { data: [string, string] } }[]>("getProgramAccounts", [program, { encoding: "base64", dataSlice: { offset: base, length: 32 }, filters: [{ memcmp: { offset: quote, bytes: USDC } }] }]);
  const list = all.map((x) => ({ key: x.pubkey, mint: new PublicKey(Buffer.from(x.account.data[0], "base64")).toBase58() })).filter((x) => prices[x.mint]);
  seen[venue] = [list.length, 0, 0];
  if (venue === "Manifest") {
    const funds = new Map<string, Map<string, number>>();
    const globals = [...new Set([USDC, ...list.map((x) => x.mint)])];
    const at = (m: string) => PublicKey.findProgramAddressSync([Buffer.from("global"), new PublicKey(m).toBuffer()], MANIFEST)[0].toBase58();
    (await accounts(globals.map(at))).forEach((d, i) => d && funds.set(globals[i], readGlobal(d)));
    const data = await accounts(list.map((x) => x.key));
    data.forEach((d, i) => d && judge(list[i].mint, { venue, keys: [list[i].key, at(list[i].mint), at(USDC)] }, readManifest(d, slot, { base: funds.get(list[i].mint), quote: funds.get(USDC) })));
  } else if (venue === "Phoenix") {
    const heads = await accounts(list.map((x) => x.key), 32);
    for (const [i, h] of heads.entries()) {
      const v = new DataView(h!.buffer);
      const bytes = phoenixBytes(Number(v.getBigUint64(16, true)), Number(v.getBigUint64(24, true)));
      const [d] = await accounts([list[i].key], bytes);
      judge(list[i].mint, { venue, keys: [list[i].key], bytes }, readPhoenix(d!, slot, now()));
    }
  } else {
    const markets = await accounts(list.map((x) => x.key));
    const key = (d: Uint8Array, at: number) => new PublicKey(d.subarray(at, at + 32)).toBase58();
    const sides = await accounts(markets.flatMap((d) => [key(d!, 200), key(d!, 232)]));
    markets.forEach((d, i) => sides[2 * i] && sides[2 * i + 1] && judge(list[i].mint, { venue, keys: [list[i].key, key(d!, 200), key(d!, 232)] }, readOpenBook(d!, sides[2 * i]!, sides[2 * i + 1]!, now())));
  }
  console.log(venue, "markets of our pairs, with any order, with orders near the price:", ...seen[venue]);
}
/* The markets with the most money near the price. */
const out = Object.fromEntries(Object.entries(best).map(([mint, fs]) => [mint, PROGRAMS.flatMap(([v]) => fs.filter((f) => f.venue === v).sort((a, b) => b.usd - a.usd).slice(0, v === "Manifest" ? 6 : 1)).map(({ usd: _, ...f }) => f)]));
for (const [m, fs] of Object.entries(best)) console.log(m, prices[m], fs.sort((a, b) => b.usd - a.usd).slice(0, 4).map((f) => `${f.venue} ${f.keys[0].slice(0, 6)} $${f.usd}`).join(", "));
writeFileSync("lib/market/books.json", `${JSON.stringify(out, null, 1)}\n`);
console.log(Object.keys(out).length, "pairs");
