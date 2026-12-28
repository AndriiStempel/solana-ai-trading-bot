import { load } from "@/lib/forward/data";
import { grid, HOUR, LIVE, simulate } from "@/lib/forward/sim";

/** Midnight UTC after the rules were written down. */
const START = Date.UTC(2026, 11, 29);
export const maxDuration = 60;

/** The comparison of ideas on new prices, checks/forward-plan.md. Worked out from public candles, so nothing has to run between visits. */
export async function GET() {
  if (process.env.MARKET === "off") return Response.json({ off: true });
  try {
    const coins = await load(START, Date.now());
    const g = grid(coins);
    const sol = coins[0].bars;
    const to = sol[sol.length - 1].t + HOUR;
    const first = sol.find((b) => b.t >= START);
    const ideas = LIVE.map((id) => { const { trades, ...r } = simulate(g, id, START); return { id, ...r, closed: trades.length }; });
    return Response.json({ start: START, to: Math.max(to, START), hold: first ? sol[sol.length - 1].c / first.o - 1 : 0, ideas }, { headers: { "Cache-Control": "public, max-age=600, s-maxage=10800, stale-while-revalidate=86400" } });
  } catch {
    return Response.json({ error: "archive unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
