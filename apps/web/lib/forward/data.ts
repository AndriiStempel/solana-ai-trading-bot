import { inflateRawSync } from "node:zlib";
import type { Bar, Coin } from "./sim";

/** The public archive data.binance.vision, read from its own storage. No key; files never change once they are there. */
const ROOT = "https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data";
const DAY = 86_400_000;

/** Symbol, one-way cost of $1,000 in % (28 December 2026), futures instead of spot. Coins without a pool of ours count as the costliest. */
const COINS: [string, number, 1?][] = [
  ["SOL", 0.03], ["PUMP", 0.15], ["JUP", 0.07], ["BONK", 0.13], ["MET", 0.19], ["PENGU", 0.12], ["JTO", 0.19], ["PYTH", 0.09], ["KMNO", 0.15], ["BOME", 0.13], ["WIF", 0.16],
  ["PIPPIN", 0.19, 1], ["USELESS", 0.29, 1], ["FARTCOIN", 0.12, 1], ["CHILLGUY", 0.19, 1], ["MEW", 0.18, 1], ["GOAT", 0.27, 1], ["POPCAT", 0.12, 1], ["GRIFFAIN", 0.16, 1], ["ZEREBRO", 0.24, 1], ["MOODENG", 0.17, 1],
  ...["RAY", "RENDER", "W", "TNSR", "TRUMP", "ME", "IO", "LAYER"].map((s): [string, number] => [s, 0.29]),
  ...["PNUT", "AI16Z", "MYRO", "SLERF", "DRIFT", "ARC", "AVAAI", "VINE", "MELANIA", "GRASS", "PONKE", "BAN", "ALCH", "SONIC"].map((s): [string, number, 1] => [s, 0.29, 1]),
];

/** The first file of a zip archive as text. Sizes come from the central directory, which is always filled in. */
export function unzip(buf: Buffer): string {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const dir = buf.readUInt32LE(end + 16);
  const at = buf.readUInt32LE(dir + 42);
  const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
  const body = buf.subarray(from, from + buf.readUInt32LE(dir + 20));
  return (buf.readUInt16LE(dir + 10) === 8 ? inflateRawSync(body) : body).toString("utf8");
}

export const parse = (csv: string): Bar[] => csv.split("\n").flatMap((line) => {
  const f = line.split(",");
  if (!/^\d+$/.test(f[0])) return [];
  const t = Number(f[0]);
  const [o, h, l, c] = f.slice(1, 5).map(Number);
  /* Spot files count in microseconds, futures files in milliseconds. */
  return [o, h, l, c].every((x) => x > 0) ? [{ t: t > 1e14 ? t / 1000 : t, o, h, l, c }] : [];
});

const iso = (t: number, n: number) => new Date(t).toISOString().slice(0, n);

/** Files that cover [from, now): whole past months in one file each, the rest day by day. */
export function plan(from: number, now: number): { every: "monthly" | "daily"; date: string; t: number }[] {
  const out: { every: "monthly" | "daily"; date: string; t: number }[] = [];
  for (let t = Math.floor(from / DAY) * DAY; t + DAY <= now; ) {
    const d = new Date(t);
    const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    /* The month's file takes a few days to appear. */
    if (d.getUTCDate() === 1 && now - next > 7 * DAY) { out.push({ every: "monthly", date: iso(t, 7), t }); t = next; }
    else { out.push({ every: "daily", date: iso(t, 10), t }); t += DAY; }
  }
  return out;
}

async function file(sym: string, futures: boolean, f: { every: string; date: string }): Promise<Bar[] | null> {
  const s = `${sym}USDT`;
  const res = await fetch(`${ROOT}/${futures ? "futures/um" : "spot"}/${f.every}/klines/${s}/1h/${s}-1h-${f.date}.zip`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`archive ${res.status}`);
  return parse(unzip(Buffer.from(await res.arrayBuffer())));
}

/** Candles from the start of the comparison, with the history the rules look back on. Ends at the last hour that SOL has. */
export async function load(start: number, now: number): Promise<Coin[]> {
  const coins: Coin[] = COINS.map(([sym, cost]) => ({ sym, cost: cost / 100, bars: [] }));
  const jobs = COINS.flatMap(([sym, , futures], j) => plan(start - (sym === "SOL" ? 30 : 7) * DAY, now).map((f) => async () => {
    const bars = await file(sym, !!futures, f);
    if (bars) coins[j].bars.push(...bars);
  }));
  await Promise.all(Array.from({ length: 48 }, async () => { for (let job = jobs.pop(); job; job = jobs.pop()) await job(); }));
  for (const c of coins) c.bars.sort((a, b) => a.t - b.t);
  const end = coins[0].bars.at(-1)?.t;
  if (end === undefined) throw new Error("no SOL candles");
  return coins.map((c) => ({ ...c, bars: c.bars.filter((b) => b.t <= end) })).filter((c) => c.bars.length);
}
