"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { buyScore, calls } from "@/lib/terminal/analyst";
import type { View } from "@/lib/client/backend";
import { signedPct } from "@/lib/format";
import { kindText, phaseText } from "@/lib/terminal/text";
import type { Kind } from "@/lib/terminal/types";
import type { Phase, Row } from "@/lib/terminal/world";
import { useStore } from "./providers";

const INK = "#f3eae0";
const PEACH = "#ffb48c";
const VIOLET = "#a084ff";
const GAIN = "#3ddc97";
const LOSS = "#ff6480";
const MUTE = "#6f6379";
const KINDS: Kind[] = ["meme", "defi", "stock", "major", "other"];
/** Score circles on the radar. One more marks the score at which the rules buy. */
const RINGS = [50, 25];
const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

type Dot = { x: number; y: number; r: number; a: number; color: string };
type Goal = Dot & { label?: string };
export type Scene = Phase | "radar";

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
};
const strong = (r: Row, v: View | null) => !r.block && !!r.f && !!v && calls(r.f, v.state.limits);

/** Where each of the 200 pairs sits in a scene. Every dot is a real pair, never decoration. */
function goals(scene: Scene, rows: Row[], view: View, w: number, h: number, time: number): Goal[] {
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) * 0.4;
  const n = rows.length;
  const vol = (r: Row) => Math.min(1, Math.log10(Math.max(r.vol24h, 1e4) / 1e4) / 4);

  /* The tilted disc is flat, so it can use more of a wide box than a globe can. */
  const wide = Math.min(w * 0.36, h * 0.62);
  if (scene === "radar") {
    const count = new Map<Kind, number>();
    rows.forEach((r) => count.set(r.kind, (count.get(r.kind) ?? 0) + 1));
    /* A sector's width follows how many pairs it holds, with a floor so that small groups stay readable. */
    const weight = (k: Kind) => (count.has(k) ? Math.max(count.get(k)!, n * 0.09) : 0);
    const sum = KINDS.reduce((a, k) => a + weight(k), 0) || 1;
    let from = -Math.PI / 2;
    const sector = new Map(KINDS.map((k) => {
      const size = (weight(k) / sum) * TAU;
      const s = [from, size] as const;
      from += size;
      return [k, s];
    }));
    const [rx, ry] = [w / 2 - 34, h / 2 - 26];
    return rows.map((r) => {
      const [start, size] = sector.get(r.kind)!;
      const angle = start + size * (0.06 + 0.88 * hash(r.mint));
      const d = r.score === null ? 1 : 0.12 + 0.8 * (1 - r.score / 100);
      return { x: cx + Math.cos(angle) * rx * d, y: cy + Math.sin(angle) * ry * d, r: 2.5 + vol(r) * 9, a: r.score === null ? 0.22 : r.block ? 0.45 : 0.95, color: r.score === null ? MUTE : r.ch24h >= 0 ? GAIN : LOSS };
    });
  }

  const held = new Map(view.state.positions.map((p, i) => [p.mint, i]));
  const best = [...rows].filter((r) => !r.block && r.score !== null).sort((a, b) => b.score! - a.score!).slice(0, 8);
  const chosen = new Map(best.map((r, i) => [r.mint, i]));

  return rows.map((r, i) => {
    const base = 1 + vol(r) * 2.1;
    if (scene === "off") {
      /* Flat line: nothing is alive until the owner starts the bot. */
      return { x: w * 0.08 + (w * 0.84 * i) / Math.max(1, n - 1), y: cy, r: base * 0.6, a: 0.7, color: MUTE };
    }
    if (scene === "wait") {
      const breath = 1 + 0.07 * Math.sin(time * 1.1);
      const d = Math.sqrt((i + 0.5) / n) * R * breath;
      return { x: cx + Math.cos(i * GOLDEN) * d, y: cy + Math.sin(i * GOLDEN) * d, r: base, a: 0.75, color: VIOLET };
    }
    if (scene === "think") {
      const c = chosen.get(r.mint);
      if (c !== undefined) {
        const a = -Math.PI / 2 + (c / best.length) * TAU + time * 0.15;
        return { x: cx + Math.cos(a) * R * 0.82, y: cy + Math.sin(a) * R * 0.82, r: 6, a: 1, color: PEACH, label: r.sym };
      }
      const a = i * GOLDEN + time * 1.4;
      const d = Math.sqrt(i / n) * R * 0.42;
      return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, r: base * 0.75, a: 0.4, color: PEACH };
    }
    if (scene === "hold") {
      const p = held.get(r.mint);
      const orbit = (d: number, a: number) => {
        const [x, y] = [Math.cos(a) * d, Math.sin(a) * d * 0.46];
        return { x: cx + x * 0.97 - y * 0.24, y: cy + x * 0.24 + y * 0.97 };
      };
      if (p !== undefined) {
        const pos = view.state.positions[p];
        return { ...orbit(wide * (0.6 + (0.55 * p) / Math.max(5, held.size)), p * 2.1 + time * (0.32 - p * 0.03)), r: 7.5, a: 1, color: r.price >= pos.entry ? GAIN : LOSS, label: r.sym };
      }
      if (i % 3) return { ...orbit(wide * (1 + 0.3 * hash(r.mint)), hash(r.sym + r.mint) * TAU + time * 0.12), r: base * 0.75, a: 0.5, color: INK };
      const d = Math.sqrt(i / n) * wide * 0.4;
      return { x: cx + Math.cos(i * GOLDEN + time * 0.2) * d, y: cy + Math.sin(i * GOLDEN + time * 0.2) * d, r: base, a: 0.9, color: PEACH };
    }
    /* Scanning: a turning globe with a band of light that passes over every pair. */
    const v = 1 - (2 * (i + 0.5)) / n;
    const ring = Math.sqrt(1 - v * v);
    const a = i * GOLDEN + time * 0.28;
    const z = Math.sin(a) * ring;
    const lit = Math.abs(v - Math.sin(time * 0.9)) < 0.1;
    return { x: cx + Math.cos(a) * ring * R, y: cy + v * R, r: base * (0.7 + 0.35 * (z + 1)) * (lit ? 1.5 : 1), a: lit ? 1 : 0.3 + 0.3 * (z + 1), color: lit ? PEACH : INK };
  });
}

/** The AI core. Its shape and colour say what the bot is doing; in radar mode the same dots become a map. */
export function Core({ radar = false, onPick, className }: { radar?: boolean; onPick?: (mint: string) => void; className?: string }) {
  const { view, lang, t } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(view);
  live.current = view;
  const still = useReducedMotion();
  const [hover, setHover] = useState<{ row: Row; x: number; y: number } | null>(null);
  const dots = useRef(new Map<string, Dot>());
  const scene: Scene = radar ? "radar" : (view?.state.vault ? view.phase : "scan");
  const latest = useRef({ scene, t });
  latest.current = { scene, t };

  useEffect(() => {
    const el = canvas.current!;
    /* Held here: the observer can still fire after React has cleared the ref on leaving the page. */
    const host = box.current!;
    const g = el.getContext("2d")!;
    let raf = 0;
    let w = 0;
    let h = 0;
    let last = 0;
    const size = () => {
      const b = host.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      [w, h] = [b.width, b.height];
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (still) draw(0);
    };
    const label = (text: string, x: number, y: number, color: string) => {
      g.lineWidth = 4;
      g.strokeStyle = "#130e1a";
      g.strokeText(text, x, y);
      g.fillStyle = color;
      g.fillText(text, x, y);
    };
    const draw = (ms: number) => {
      const v = live.current;
      if (!v || !w || !h) return;
      const { scene, t } = latest.current;
      const time = still ? 1.2 : ms / 1000;
      const rows = v.rows;
      const to = goals(scene, rows, v, w, h, time);
      const pull = still ? 1 : 1 - Math.exp(-Math.min(0.1, (ms - last) / 1000) * 4.2);
      last = ms;
      const from = buyScore(live.current?.state.limits ?? { style: "careful" });
      const rings = [from, ...RINGS];
      g.clearRect(0, 0, w, h);
      g.font = `600 ${scene === "radar" ? 14 : 13}px "Fira Sans Condensed", sans-serif`;
      g.textAlign = "center";

      if (scene === "radar") {
        g.lineWidth = 1;
        for (const s of rings) {
          const d = 0.12 + 0.8 * (1 - s / 100);
          g.beginPath();
          g.ellipse(w / 2, h / 2, (w / 2 - 34) * d, (h / 2 - 26) * d, 0, 0, TAU);
          g.strokeStyle = s === from ? "rgba(255,180,140,.6)" : "#352a42";
          g.stroke();
          if (s === from) {
            g.fillStyle = "rgba(255,180,140,.07)";
            g.fill();
          }
          label(String(s), w / 2, h / 2 - (h / 2 - 26) * d + 4, s === from ? PEACH : "#988b9f");
        }
      }

      const placed: Dot[] = [];
      rows.forEach((r, i) => {
        let d = dots.current.get(r.mint);
        const q = to[i];
        if (!d) dots.current.set(r.mint, (d = { ...q, x: w / 2, y: h / 2 }));
        d.x += (q.x - d.x) * pull;
        d.y += (q.y - d.y) * pull;
        d.r += (q.r - d.r) * pull;
        d.a += (q.a - d.a) * pull;
        d.color = q.color;
        placed[i] = d;
      });

      if (scene === "think") {
        g.strokeStyle = PEACH;
        g.lineWidth = 1;
        rows.forEach((_, i) => {
          if (!to[i].label) return;
          g.globalAlpha = still ? 0.5 : 0.35 + 0.35 * Math.sin(time * 3 + i);
          g.beginPath();
          g.moveTo(w / 2, h / 2);
          g.lineTo(placed[i].x, placed[i].y);
          g.stroke();
        });
      }
      rows.forEach((r, i) => {
        const d = placed[i];
        g.globalAlpha = d.a;
        g.fillStyle = d.color;
        g.beginPath();
        g.arc(d.x, d.y, Math.max(0.5, d.r), 0, TAU);
        g.fill();
        if (scene === "radar" && strong(r, live.current)) {
          g.strokeStyle = PEACH;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(d.x, d.y, d.r + 4, 0, TAU);
          g.stroke();
        }
      });
      g.globalAlpha = 1;

      if (scene === "radar") {
        const boxes = rings.map((s) => { const y = h / 2 - (h / 2 - 26) * (0.12 + 0.8 * (1 - s / 100)); return [w / 2 - 12, y - 10, w / 2 + 12, y + 6]; });
        const top = rows.map((r, i) => ({ r, d: placed[i] })).filter((x) => !x.r.block && (x.r.score ?? 0) >= 62).sort((a, b) => b.r.score! - a.r.score!).slice(0, w < 500 ? 10 : 18);
        for (const { r, d } of top) {
          const half = g.measureText(r.sym).width / 2 + 3;
          const y = d.y - d.r - 8;
          const b = [d.x - half, y - 13, d.x + half, y + 3];
          if (boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
          boxes.push(b);
          label(r.sym, d.x, y, INK);
        }
        /* Sector names go to the corners of their own arc. */
        for (const k of KINDS) {
          const own = to.filter((_, i) => rows[i].kind === k);
          if (!own.length) continue;
          const a = Math.atan2(own.reduce((s, p) => s + p.y - h / 2, 0), own.reduce((s, p) => s + p.x - w / 2, 0));
          label(kindText(t, k), Math.max(36, Math.min(w - 36, w / 2 + Math.cos(a) * (w / 2 - 30))), Math.max(16, Math.min(h - 8, h / 2 + Math.sin(a) * (h / 2 - 8))), VIOLET);
        }
      } else {
        rows.forEach((_, i) => to[i].label && label(to[i].label!, placed[i].x, placed[i].y - placed[i].r - 6, INK));
      }
    };
    const loop = (ms: number) => {
      draw(ms);
      raf = requestAnimationFrame(loop);
    };
    const watch = new ResizeObserver(size);
    watch.observe(host);
    size();
    let slow: ReturnType<typeof setInterval> | undefined;
    if (still) slow = setInterval(() => draw(0), 1_000);
    else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(slow);
      watch.disconnect();
    };
  }, [still]);

  const find = (e: { clientX: number; clientY: number }) => {
    const b = box.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - b.left, e.clientY - b.top];
    let best: Row | null = null;
    let near = 18;
    for (const r of live.current?.rows ?? []) {
      const d = dots.current.get(r.mint);
      const gap = d ? Math.hypot(d.x - x, d.y - y) - d.r : 99;
      if (gap < near) [near, best] = [gap, r];
    }
    return best ? { row: best, x, y } : null;
  };
  const count = useMemo(() => view?.rows.filter((r) => strong(r, view)).length ?? 0, [view]);

  return (
    <div ref={box} className={`relative overflow-hidden ${className ?? ""}`} onPointerMove={(e) => radar && setHover(find(e))} onPointerLeave={() => setHover(null)} onClick={(e) => { const hit = radar && find(e); if (hit) onPick?.(hit.row.mint); }} style={{ cursor: hover ? "pointer" : undefined }}>
      <canvas ref={canvas} data-scene={scene} className="absolute inset-0 size-full" role="img" aria-label={radar ? t(`Радар: ${view?.rows.length ?? 0} пар, сильних сигналів ${count}. Те саме є у списку пар.`, `Radar: ${view?.rows.length ?? 0} pairs, ${count} strong signals. The pair list holds the same data.`, `Радар: ${view?.rows.length ?? 0} пар, сильных сигналов ${count}. То же есть в списке пар.`) : phaseText(t, view?.phase ?? "off")} />
      {hover && (
        <div className="num pointer-events-none absolute z-10 rounded-md border border-line bg-raised px-3 py-1.5 text-[15px] whitespace-nowrap" style={{ left: Math.min(hover.x + 12, (box.current?.clientWidth ?? 300) - 170), top: Math.max(4, hover.y - 54) }}>
          <b>{hover.row.sym}</b> <span className={hover.row.ch24h >= 0 ? "text-gain" : "text-loss"}>{signedPct(lang, hover.row.ch24h)}</span>
          <div className="text-soft">{hover.row.score === null ? t("ще немає історії", "no history yet", "истории пока нет") : t(`оцінка ${hover.row.score}`, `score ${hover.row.score}`, `оценка ${hover.row.score}`)}</div>
        </div>
      )}
    </div>
  );
}
