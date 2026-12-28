import type { NextRequest } from "next/server";
import { live } from "@/lib/server/live";
import { apply, type Action } from "@/lib/terminal/actions";

export async function POST(request: NextRequest) {
  /* Another site can post a form here but cannot set a JSON type without a CORS check. */
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "json only" }, { status: 415 });
  try {
    const action = (await request.json()) as Action;
    live().act((s, m) => apply(s, action, m));
    return Response.json(live().view());
  } catch {
    return Response.json({ error: "rejected" }, { status: 400 });
  }
}
