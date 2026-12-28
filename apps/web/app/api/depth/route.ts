import type { NextRequest } from "next/server";
import { live } from "@/lib/server/live";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const mint = query.get("mint") ?? "";
  if (!live().focus(mint)) return Response.json({ error: "unknown pair" }, { status: 404 });
  try {
    return Response.json(await live().depthOf(mint));
  } catch {
    return Response.json({ error: "data source unavailable" }, { status: 502 });
  }
}
