import { fetchPairs } from "@/lib/market/jupiter";

export const dynamic = "force-dynamic";
/**
 * The 200 most traded pairs. The full token list weighs megabytes, so the server trims it, and the host
 * keeps the answer for a quarter of an hour. Prices in it may be old: visitors read those from Jupiter.
 */
export async function GET() {
  try {
    return Response.json(await fetchPairs(), { headers: { "cache-control": "public, s-maxage=900, stale-while-revalidate=3600" } });
  } catch {
    return Response.json({ error: "data source unavailable" }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
