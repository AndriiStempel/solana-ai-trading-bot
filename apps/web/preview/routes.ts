/** The single-file preview has no server, so each route becomes a plain #name. */
export const toHash = (path: string) => (path === "/" ? "#home" : path === "/settings" ? "#preferences" : "#" + path.slice(1).replace("/", "-"));

export function toPath(hash: string): string {
  const name = hash.slice(1);
  if (name === "preferences") return "/settings";
  if (/^market-(sol|jup|jto|pyth)$/.test(name)) return name.replace("market-", "/market/");
  return ["account", "market", "bot", "history"].includes(name) ? "/" + name : "/";
}
