import { base58 } from "../security/transaction";

/**
 * Reads order books straight from the accounts of three on-chain exchanges: Phoenix, Manifest and OpenBook V2.
 * Only parsing here, no network. Layouts are checked against the exchanges' own libraries (scripts/books.ts, tests/books.test.ts).
 */
export type Venue = "Phoenix" | "Manifest" | "OpenBook";
/** Price in dollars, size in whole tokens. */
export type Order = { price: number; size: number };
export type Book = { bids: Order[]; asks: Order[] };

const NIL = 0xffffffff;
const GLOBAL_HEAD = 96;
const who = (b: Uint8Array, at: number) => base58(b.subarray(at, at + 32));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u64 = (d: DataView, at: number) => Number(d.getBigUint64(at, true));
const big = (d: DataView, at: number) => u64(d, at) + u64(d, at + 8) * 2 ** 64;
const sorted = (b: Book): Book => ({ bids: b.bids.sort((x, y) => y.price - x.price), asks: b.asks.sort((x, y) => x.price - y.price) });
const good = (o: Order) => o.price > 0 && o.size > 0 && Number.isFinite(o.price * o.size);

/** Walks a binary tree without recursion. A damaged account ends in an error, never in an endless loop. */
function walk(root: number, none: number, limit: number, visit: (at: number) => [number, number]) {
  const todo = [root];
  let seen = 0;
  while (todo.length) {
    const at = todo.pop()!;
    if (at === none) continue;
    if (++seen > limit) throw new Error("damaged tree");
    todo.push(...visit(at));
  }
}

/** Manifest's shared deposits of one token, by trader. Orders of the "global" kind are paid from here. */
export function readGlobal(data: Uint8Array): Map<string, number> {
  const d = view(data);
  const out = new Map<string, number>();
  walk(d.getUint32(76, true), NIL, data.length / 64, (node) => {
    const o = GLOBAL_HEAD + node;
    out.set(who(data, o + 16), u64(d, o + 48));
    return [d.getUint32(o, true), d.getUint32(o + 4, true)];
  });
  return out;
}

/** Manifest keeps the whole market in one account: a 256-byte head, then 80-byte blocks. */
export function readManifest(data: Uint8Array, slot: number, funds: { base?: Map<string, number>; quote?: Map<string, number> } = {}): Book {
  const d = view(data);
  const [base, quote] = [data[9], data[10]];
  const book: Book = { bids: [], asks: [] };
  for (const [at, side, purse] of [[156, book.bids, funds.quote], [164, book.asks, funds.base]] as const) {
    const shared: { trader: string; order: Order }[] = [];
    walk(d.getUint32(at, true), NIL, data.length / 80, (node) => {
      const o = 256 + node;
      const until = d.getUint32(o + 52, true);
      const order = { price: (big(d, o + 16) / 1e18) * 10 ** (base - quote), size: u64(d, o + 32) / 10 ** base };
      if ((until === 0 || until > slot) && good(order)) {
        if (data[o + 57] === 3) shared.push({ trader: who(data, 256 + d.getUint32(o + 48, true) + 16), order });
        else side.push(order);
      }
      return [d.getUint32(o, true), d.getUint32(o + 4, true)];
    });
    /* A trader may promise the same deposit in many orders. It counts once, for the best prices first. */
    const left = new Map(purse);
    const buy = side === book.bids;
    shared.sort((x, y) => (buy ? y.order.price - x.order.price : x.order.price - y.order.price));
    for (const { trader, order } of shared) {
      const has = left.get(trader) ?? 0;
      const need = buy ? order.price * order.size * 10 ** quote : order.size * 10 ** base;
      const size = order.size * Math.min(1, has / need);
      if (size > 0) side.push({ price: order.price, size });
      left.set(trader, Math.max(0, has - need));
    }
  }
  return sorted(book);
}

/** How many bytes from the start of a Phoenix market hold its orders. The traders behind them are not needed. */
export const phoenixBytes = (bids: number, asks: number) => 880 + 64 + 64 * (bids + asks);

/** Phoenix: an 832-byte head, six numbers, then the trees of bids and asks with 64-byte nodes counted from 1. */
export function readPhoenix(data: Uint8Array, slot: number, now: number): Book {
  const d = view(data);
  const [base, quote] = [d.getUint32(40, true), d.getUint32(120, true)];
  const [room, askRoom] = [u64(d, 16), u64(d, 24)];
  const baseLot = u64(d, 112);
  const tick = u64(d, 200);
  const raw = Math.max(1, d.getUint32(312, true));
  const book: Book = { bids: [], asks: [] };
  for (const [at, size, side] of [[880, room, book.bids], [880 + 32 + 64 * room, askRoom, book.asks]] as const) {
    walk(d.getUint32(at, true), 0, size, (node) => {
      const o = at + 32 + 64 * (node - 1);
      const [lastSlot, lastTime] = [u64(d, o + 48), u64(d, o + 56)];
      const order = { price: (u64(d, o + 16) * tick) / 10 ** quote / raw, size: (u64(d, o + 40) * baseLot) / 10 ** base };
      if (!(lastSlot && lastSlot < slot) && !(lastTime && lastTime < now) && good(order)) side.push(order);
      return [d.getUint32(o, true), d.getUint32(o + 4, true)];
    });
  }
  return sorted(book);
}

/** OpenBook V2 keeps bids and asks in accounts of their own. Orders tied to an oracle are left out: their price is not in the book. */
export function readOpenBook(market: Uint8Array, bids: Uint8Array, asks: Uint8Array, now: number): Book {
  const m = view(market);
  const [base, quote] = [market[9], market[10]];
  const [quoteLot, baseLot] = [u64(m, 448), u64(m, 456)];
  const side = (data: Uint8Array) => {
    const d = view(data);
    const out: Order[] = [];
    if (d.getUint32(12, true)) {
      walk(d.getUint32(8, true), -1, 1024, (node) => {
        const o = 840 + 88 * node;
        if (data[o] === 1) return [d.getUint32(o + 24, true), d.getUint32(o + 28, true)];
        if (data[o] === 2) {
          const life = d.getUint16(o + 2, true);
          const order = { price: ((u64(d, o + 16) * quoteLot) / baseLot) * 10 ** (base - quote), size: (u64(d, o + 56) * baseLot) / 10 ** base };
          if (!(life && u64(d, o + 64) + life < now) && good(order)) out.push(order);
        }
        return [-1, -1];
      });
    }
    return out;
  };
  return sorted({ bids: side(bids), asks: side(asks) });
}
