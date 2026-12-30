import type { NextRequest } from "next/server";
import { fetchBusiestPool, fetchCandles, geckoBacklog } from "@/lib/market/gecko";
import POOLS from "@/lib/market/pools.json";
import { BAR } from "@/lib/terminal/signals";

export const dynamic = "force-dynamic";
const busy = () => Response.json({ busy: true }, { status: 202, headers: { "cache-control": "no-store" } });

/**
 * Quarter-hour candles of one pair, kept by the host until the next candle closes and shared by all visitors.
 * The source allows few calls, so a busy server says so at once (202, as an error would fill the visitor's console) and the visitor's browser asks the source itself.
 */
export async function GET(request: NextRequest) {
  const mint = request.nextUrl.searchParams.get("mint") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return Response.json({ error: "bad pair" }, { status: 400 });
  if (geckoBacklog() > 0) return busy();
  try {
    const pool = (POOLS as Record<string, string>)[mint] ?? (await fetchBusiestPool(mint));
    if (!pool) return Response.json({ error: "unknown pair" }, { status: 404 });
    const candles = await fetchCandles(pool, mint, "15m", 1_000, undefined, 1);
    const left = Math.ceil((BAR - (Date.now() % BAR)) / 1000);
    return Response.json(candles, { headers: { "cache-control": `public, s-maxage=${left}` } });
  } catch {
    return busy();
  }
}
