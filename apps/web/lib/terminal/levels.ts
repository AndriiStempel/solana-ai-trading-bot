import type { Candle } from "./types";

export type Level = { price: number; touches: number };
export type Zone = { from: number; to: number; share: number };

/** Prices where the chart turned more than once, nearest to the current price on each side. */
export function levels(cs: Candle[], perSide = 2): Level[] {
  const xs = cs.slice(-240);
  if (xs.length < 30) return [];
  const now = xs[xs.length - 1].c;
  const range = xs.reduce((a, c) => a + (c.h - c.l), 0) / xs.length;
  const near = Math.max(range * 0.8, now * 0.0008);
  const turns: number[] = [];
  const w = 4;
  for (let i = w; i < xs.length - w; i++) {
    const around = xs.slice(i - w, i + w + 1);
    if (xs[i].h === Math.max(...around.map((c) => c.h))) turns.push(xs[i].h);
    if (xs[i].l === Math.min(...around.map((c) => c.l))) turns.push(xs[i].l);
  }
  turns.sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const p of turns) {
    const g = groups[groups.length - 1];
    if (g && p - g[0] <= near) g.push(p);
    else groups.push([p]);
  }
  const all = groups.filter((g) => g.length > 1).map((g) => ({ price: g.reduce((a, b) => a + b, 0) / g.length, touches: g.length }));
  const pick = (side: Level[]) => side.sort((a, b) => b.touches - a.touches || Math.abs(a.price - now) - Math.abs(b.price - now)).slice(0, perSide);
  return [...pick(all.filter((l) => l.price > now + near / 2)), ...pick(all.filter((l) => l.price < now - near / 2))];
}

/** Price bands where the most volume traded. Buyers and sellers met there before, so depth tends to gather. */
export function zones(cs: Candle[], count = 2): Zone[] {
  const xs = cs.slice(-240);
  const low = Math.min(...xs.map((c) => c.l));
  const high = Math.max(...xs.map((c) => c.h));
  const total = xs.reduce((a, c) => a + c.v, 0);
  if (xs.length < 30 || !(high > low) || !total) return [];
  const n = 40;
  const size = (high - low) / n;
  const bins = Array<number>(n).fill(0);
  for (const c of xs) {
    const a = Math.min(n - 1, Math.floor((c.l - low) / size));
    const b = Math.min(n - 1, Math.floor((c.h - low) / size));
    for (let k = a; k <= b; k++) bins[k] += c.v / (b - a + 1);
  }
  const used = Array<boolean>(n).fill(false);
  const out: Zone[] = [];
  while (out.length < count) {
    let top = -1;
    for (let k = 0; k < n; k++) if (!used[k] && (top < 0 || bins[k] > bins[top])) top = k;
    if (top < 0 || bins[top] === 0) break;
    let [a, b] = [top, top];
    while (a > 0 && !used[a - 1] && bins[a - 1] > bins[top] * 0.6) a--;
    while (b < n - 1 && !used[b + 1] && bins[b + 1] > bins[top] * 0.6) b++;
    for (let k = Math.max(0, a - 1); k <= Math.min(n - 1, b + 1); k++) used[k] = true;
    out.push({ from: low + a * size, to: low + (b + 1) * size, share: bins.slice(a, b + 1).reduce((x, y) => x + y, 0) / total });
  }
  return out;
}
