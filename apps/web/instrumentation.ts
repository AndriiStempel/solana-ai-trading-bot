/** Starts the market feed with the server, so the paper account trades with no page open. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.MARKET !== "off" && !process.env.VERCEL) (await import("./lib/server/live")).live();
}
