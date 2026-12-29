import found from "../market/books.json";
import { readGlobal, readManifest, readOpenBook, readPhoenix, type Book, type Order, type Venue } from "../market/books";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
type Market = { venue: Venue; keys: string[]; bytes?: number };
const MARKETS = found as unknown as Record<string, Market[]>;
export type Line = Order & { venue: Venue };
/** Orders of every exchange together, best price first, and which exchanges were read. */
export type Books = { t: number; venues: Venue[]; bids: Line[]; asks: Line[] };

export const hasBook = (mint: string) => Object.hasOwn(MARKETS, mint);

type Reply = { context: { slot: number }; value: ({ data: [string, string] } | null)[] };
async function ask(keys: string[], length: number): Promise<Reply> {
  const params = [keys, { encoding: "base64", commitment: "confirmed", ...(length ? { dataSlice: { offset: 0, length } } : {}) }];
  for (let i = 0; ; i++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params }), signal: AbortSignal.timeout(8_000), cache: "no-store" });
    const body = res.ok ? ((await res.json()) as { result?: Reply }) : null;
    if (body?.result) return body.result;
    if (i === 2) throw new Error("rpc");
    await new Promise((r) => setTimeout(r, 700 * (i + 1)));
  }
}
const spot = (m: Market, key: string) => `${m.bytes ?? 0}:${key}`;

export async function readBooks(mint: string): Promise<Books> {
  const markets = MARKETS[mint];
  const calls = new Map<number, Set<string>>();
  for (const m of markets) calls.set(m.bytes ?? 0, new Set([...(calls.get(m.bytes ?? 0) ?? []), ...m.keys]));
  const data = new Map<string, Uint8Array>();
  let slot = 0;
  /* The public node refuses these calls in one batch, so each goes alone. When one fails, the other exchanges still show. */
  await Promise.all([...calls].map(async ([length, keys]) => {
    const list = [...keys];
    const reply = await ask(list, length).catch(() => null);
    if (!reply) return;
    slot = Math.max(slot, reply.context.slot);
    reply.value.forEach((v, i) => v && data.set(`${length}:${list[i]}`, Buffer.from(v.data[0], "base64")));
  }));
  const now = Math.floor(Date.now() / 1000);
  const read = (m: Market): Book | null => {
    const [a, b, c] = m.keys.map((k) => data.get(spot(m, k)));
    if (!a) return null;
    if (m.venue === "Manifest") return readManifest(a, slot, { base: b && readGlobal(b), quote: c && readGlobal(c) });
    if (m.venue === "Phoenix") return readPhoenix(a, slot, now);
    return b && c ? readOpenBook(a, b, c, now) : null;
  };
  const out: Books = { t: Date.now(), venues: [], bids: [], asks: [] };
  for (const m of markets) {
    let book: Book | null = null;
    try {
      book = read(m);
    } catch {
      /* One unreadable market does not hide the others. */
    }
    if (!book) continue;
    if (!out.venues.includes(m.venue)) out.venues.push(m.venue);
    out.bids.push(...book.bids.map((o) => ({ ...o, venue: m.venue })));
    out.asks.push(...book.asks.map((o) => ({ ...o, venue: m.venue })));
  }
  if (!out.venues.length) throw new Error("no market could be read");
  out.bids = out.bids.sort((x, y) => y.price - x.price).slice(0, 120);
  out.asks = out.asks.sort((x, y) => x.price - y.price).slice(0, 120);
  return out;
}
