/** Ukrainian texts stay in the code; the language switch offers English and Russian. */
export type Lang = "en" | "ru" | "uk";
const locale = (lang: Lang) => ({ en: "en-US", ru: "ru-RU", uk: "uk-UA" })[lang];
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
export const signedPct = (lang: Lang, share: number, digits = 2) => `${sign(share * 100, digits)}${nf(lang, digits, digits).format(Math.abs(share * 100))}%`;
export const num = (lang: Lang, n: number, max = 2) => nf(lang, 0, max).format(n).replace("-", "−");

const SUB = "₀₁₂₃₄₅₆₇₈₉";
/** Token prices span ten orders of magnitude. 0.0₅123 means five zeros after the point, then 123. */
export function price(lang: Lang, n: number): string {
  if (!(n > 0)) return "0";
  if (n >= 0.001) {
    const d = n >= 1000 ? 1 : n >= 100 ? 2 : n >= 1 ? 3 : n >= 0.1 ? 4 : n >= 0.01 ? 5 : 6;
    return nf(lang, d, d).format(n);
  }
  const [digits, exp] = n.toExponential(3).split("e-");
  return `0${lang === "en" ? "." : ","}0${[...String(Number(exp) - 1)].map((c) => SUB[Number(c)]).join("")}${digits.replace(".", "")}`;
}

export function compact(lang: Lang, n: number): string {
  const a = Math.abs(n);
  const [d, unit] = a >= 1e9 ? [1e9, lang === "en" ? "B" : " млрд"] : a >= 1e6 ? [1e6, lang === "en" ? "M" : " млн"] : a >= 1e3 ? [1e3, { en: "K", ru: " тыс", uk: " тис" }[lang]] : [1, ""];
  const v = n / d;
  return `$${nf(lang, 0, Math.abs(v) >= 100 || d === 1 ? 0 : 1).format(v)}${unit}`;
}

/** Reads "1 234,5" and "1,234.5". Returns null for anything that is not a plain positive number. */
export function parseAmount(text: string): number | null {
  const s = text.replace(/[\s\u00a0\u202f]/g, "").replace(/,(?=\d{3}(\D|$))(?=.*\.)/g, "").replace(",", ".");
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && Number.isFinite(n) ? n : null;
}

const df = (lang: Lang, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(lang), { hourCycle: "h23", ...o });
export const dateTime = (lang: Lang, t: number) => df(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(t);
export const day = (lang: Lang, t: number) => df(lang, { day: "numeric", month: "long" }).format(t);
export const monthYear = (lang: Lang, t: number) => df(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(t).replace(/ [гр]\.$/, "");
/** Short date of a UTC day, the same in every time zone. */
export const utcDay = (lang: Lang, t: number) => df(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(t).replace(".", "");
/** Date and time in UTC, for the exact ends of a test period. */
export const utcTime = (lang: Lang, t: number) => df(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(t);
export const time = (lang: Lang, t: number, seconds = false) => df(lang, { hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined }).format(t);
export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
/** Labels for the two ends of a time axis: hours when both fall on one day, dates otherwise. */
export const ends = (lang: Lang, a: number, b: number): [string, string] => (day(lang, a) === day(lang, b) ? [time(lang, a), time(lang, b)] : [day(lang, a), day(lang, b)]);
/** Ukrainian or Russian noun form for a whole number: 1 угода, 2 угоди, 5 угод. */
export const plural = (n: number, one: string, few: string, many: string) => ({ one, few }[new Intl.PluralRules("uk").select(n) as "one" | "few"] ?? many);
