import type { NextRequest } from "next/server";
import { hasBook, readBooks } from "@/lib/server/books";

/** Real orders of one pair, read from the chain. Public data, nothing here can sign or send. */
export async function GET(request: NextRequest) {
  const mint = request.nextUrl.searchParams.get("mint") ?? "";
  if (!hasBook(mint) || process.env.MARKET === "off") return Response.json({ none: true }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } });
  try {
    return Response.json(await readBooks(mint), { headers: { "Cache-Control": "public, max-age=5, s-maxage=15, stale-while-revalidate=30" } });
  } catch {
    return Response.json({ error: "network unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
