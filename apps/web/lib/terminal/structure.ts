import type { Candle } from "./types";

/**
 * Market structure as many traders draw it: broken highs and lows, zones where a strong move began,
 * price gaps and false breakouts. Written from the general ideas; no code of any indicator is used.
 * It explains the chart. The bot's decisions do not depend on it.
 */
const SIDE = 3;

export type Break = { t: number; price: number; up: boolean; /** The direction changed, as opposed to a continued one. */ turn: boolean };
export type Area = { from: number; to: number; t: number; up: boolean; kind: "block" | "gap" };
export type Structure = { up: boolean | null; breaks: Break[]; areas: Area[]; /** A wick beyond an old high or low that did not hold. */ sweep: { t: number; price: number; up: boolean } | null; /** Place inside the current range, from 0 at the low to 1 at the high. */ place: number | null };

/** Uses closed candles only, and a turning point counts once three later candles confirm it. */
export function structure(bars: Candle[]): Structure {
  let up: boolean | null = null;
  let high: { p: number; i: number } | null = null;
  let low: { p: number; i: number } | null = null;
  let top: number | null = null;
  let bottom: number | null = null;
  const breaks: Break[] = [];
  let areas: Area[] = [];
  let sweep: Structure["sweep"] = null;
  const mean = bars.reduce((a, b) => a + b.h - b.l, 0) / Math.max(1, bars.length);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const k = i - SIDE;
    if (k >= SIDE) {
      /* Neighbouring candles often share an extreme; the first of them counts. */
      const near = bars.slice(k - SIDE, i + 1);
      if (near.every((x, j) => (j < SIDE ? x.h < bars[k].h : x.h <= bars[k].h))) [high, top] = [{ p: bars[k].h, i: k }, bars[k].h];
      if (near.every((x, j) => (j < SIDE ? x.l > bars[k].l : x.l >= bars[k].l))) [low, bottom] = [{ p: bars[k].l, i: k }, bars[k].l];
    }
    for (const side of [true, false]) {
      const level = side ? high : low;
      if (!level || level.i === i) continue;
      if (side ? b.c > level.p : b.c < level.p) {
        breaks.push({ t: b.t, price: level.p, up: side, turn: up !== null && up !== side });
        up = side;
        /* The last candle against the move, before it began. */
        for (let j = i - 1; j >= Math.max(0, level.i); j--) {
          if (side ? bars[j].c < bars[j].o : bars[j].c > bars[j].o) {
            areas.push({ from: bars[j].l, to: bars[j].h, t: bars[j].t, up: side, kind: "block" });
            break;
          }
        }
        if (side) high = null;
        else low = null;
      } else if (side ? b.h > level.p : b.l < level.p) sweep = { t: b.t, price: level.p, up: side };
    }
    /* A zone is spent once a candle closes on its far side. */
    areas = areas.filter((a) => (a.up ? b.c >= a.from : b.c <= a.to));
    const [a, c] = [bars[i - 2], b];
    if (a && c.l - a.h > mean * 0.5) areas.push({ from: a.h, to: c.l, t: bars[i - 1].t, up: true, kind: "gap" });
    if (a && a.l - c.h > mean * 0.5) areas.push({ from: c.h, to: a.l, t: bars[i - 1].t, up: false, kind: "gap" });
  }
  const last = bars[bars.length - 1];
  const place = last && top !== null && bottom !== null && top > bottom ? Math.max(0, Math.min(1, (last.c - bottom) / (top - bottom))) : null;
  const fresh = sweep && last && last.t - sweep.t <= 16 * ((bars[1]?.t ?? 0) - (bars[0]?.t ?? 0)) ? sweep : null;
  /* The nearest two zones on each side are enough to read a chart. */
  const pick = (side: boolean) => areas.filter((a) => a.up === side).sort((a, b) => Math.abs((a.from + a.to) / 2 - last.c) - Math.abs((b.from + b.to) / 2 - last.c)).slice(0, 2);
  return { up, breaks: breaks.slice(-8), areas: last ? [...pick(true), ...pick(false)] : [], sweep: fresh, place };
}
