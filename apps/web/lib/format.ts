import { fromUnits, type Sym } from "./tokens";

export type Lang = "uk" | "en";
const locale = (lang: Lang) => (lang === "uk" ? "uk-UA" : "en-US");
const cache = new Map<string, Intl.NumberFormat>();
function nf(lang: Lang, min: number, max: number) {
  const key = `${lang}${min}${max}`;
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat(locale(lang), { minimumFractionDigits: min, maximumFractionDigits: max })));
  return f;
}
const sign = (n: number, digits: number) => {
  const r = Number(n.toFixed(digits));
  return r > 0 ? "+" : r < 0 ? "−" : "";
};

export const usd = (lang: Lang, n: number, digits = 2) => `${Number(n.toFixed(digits)) < 0 ? "−" : ""}$${nf(lang, digits, digits).format(Math.abs(n))}`;
export const signedUsd = (lang: Lang, n: number) => `${sign(n, 2)}$${nf(lang, 2, 2).format(Math.abs(n))}`;
export const signedPct = (lang: Lang, share: number) => `${sign(share * 100, 2)}${nf(lang, 2, 2).format(Math.abs(share * 100))}%`;
export const price = (lang: Lang, n: number) => {
  const d = n >= 100 ? 2 : n >= 1 ? 3 : 4;
  return `$${nf(lang, d, d).format(n)}`;
};
export const tokens = (lang: Lang, sym: Sym, units: number) => {
  const n = fromUnits(sym, units);
  const max = n !== 0 && Math.abs(n) < 0.001 ? 9 : sym === "USDC" ? 2 : Math.abs(n) >= 100 ? 2 : 4;
  return `${nf(lang, 0, max).format(n).replace("-", "−")} ${sym}`;
};
export const signedTokens = (lang: Lang, sym: Sym, units: number) => (units > 0 ? "+" : "") + tokens(lang, sym, units);
/** Exact amount for an input field. */
export const plain = (sym: Sym, units: number) => fromUnits(sym, units).toFixed(9).replace(/\.?0+$/, "");
export const pct = (lang: Lang, n: number, digits = 0) => `${nf(lang, 0, digits).format(n)}%`;

export const dateTime = (lang: Lang, t: number) =>
  new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t);
export const day = (lang: Lang, t: number) => new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "long" }).format(t);
export const time = (lang: Lang, t: number, seconds = false) =>
  new Intl.DateTimeFormat(locale(lang), { hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined, hourCycle: "h23" }).format(t);
