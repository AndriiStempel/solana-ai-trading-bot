/** The static build has no server, so each route becomes a plain #name. The overview opens first. */
const NAMES: Record<string, string> = { "/": "home", "/overview": "overview", "/terminal": "terminal", "/fresh": "fresh", "/account": "vault", "/results": "backtest", "/history": "history", "/settings": "preferences" };
/* Links inside the landing page (#how, #fees) must not leave it. */
const LANDING = ["home", "how", "security", "fees", "risks"];

export const toHash = (path: string) => `#${NAMES[path] ?? "overview"}`;
export function toPath(hash: string): string {
  const name = hash.slice(1);
  if (LANDING.includes(name)) return "/";
  return Object.keys(NAMES).find((p) => NAMES[p] === name) ?? "/overview";
}
