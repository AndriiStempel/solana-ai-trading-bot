import type { NextRequest } from "next/server";
import type { Interval } from "@/lib/server/gecko";
import { live } from "@/lib/server/live";

const INTERVALS: Interval[] = ["1m", "5m", "15m", "1h", "4h", "1d"];
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const mint = query.get("mint") ?? "";
  const tf = query.get("tf") as Interval;
  if (!INTERVALS.includes(tf)) return Response.json({ error: "bad interval" }, { status: 400 });
  if (!live().focus(mint)) return Response.json({ error: "unknown pair" }, { status: 404 });
  try {
    return Response.json(await live().candles(mint, tf));
  } catch {
    return Response.json({ error: "data source unavailable" }, { status: 502 });
  }
}
