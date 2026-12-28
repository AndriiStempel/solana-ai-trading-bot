"use client";

import { useEffect, useRef, useState } from "react";
import { dateTime, ends as axis, usd } from "@/lib/format";
import { useStore } from "./providers";

export type Line = { name: string; color: string; dash?: boolean; values: number[] };

/** Value over time. One dollar axis, a label at each line's end and a crosshair that reads every line. */
export function TimeChart({ times, lines, height = 220, title }: { times: number[]; lines: Line[]; height?: number; title: string }) {
  const { lang, t } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const n = times.length;
  const all = lines.flatMap((l) => l.values);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  const pad = Math.max((hi - lo) * 0.12, hi * 0.002);
  lo -= pad;
  hi += pad;
  const [left, right, top, bottom] = [4, 66, 10, 24];
  const span = times[n - 1] - times[0] || 1;
  const x = (i: number) => left + ((times[i] - times[0]) / span) * (w - left - right);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
  const near = (px: number) => {
    const at = times[0] + ((px - left) / (w - left - right)) * span;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(times[i] - at) < Math.abs(times[best] - at)) best = i;
    return best;
  };
  const ends = lines.map((l) => ({ l, y: y(l.values[n - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16);
  const grid = [0.15, 0.5, 0.85].map((k) => lo + (hi - lo) * k);
  const digits = hi - lo < 20 ? 2 : 0;

  return (
    <div>
      {lines.length > 1 && (
        <ul className="m-0 mb-1 flex list-none flex-wrap gap-x-5 p-0 text-soft">
          {lines.map((l) => <li key={l.name} className="flex items-center gap-2"><svg width="18" height="4" aria-hidden><path d="M0 2h18" stroke={l.color} strokeWidth="2.5" strokeDasharray={l.dash ? "5 3" : undefined} /></svg>{l.name}</li>)}
        </ul>
      )}
      <div ref={box} className="relative touch-pan-y" style={{ height }} onPointerMove={(e) => setHover(near(e.clientX - box.current!.getBoundingClientRect().left))} onPointerLeave={() => setHover(null)}>
        {w > 0 && n > 1 && (
          <svg width={w} height={height} role="img" aria-label={`${title}: ${lines.map((l) => `${l.name} ${usd(lang, l.values[0], 0)} → ${usd(lang, l.values[n - 1], 0)}`).join("; ")}`}>
            {grid.map((v) => <g key={v}><path d={`M${left} ${y(v)}H${w - right}`} stroke="#271f32" /></g>)}
            <text x={left} y={height - 6} className="fill-mute text-[13px]">{axis(lang, times[0], times[n - 1])[0]}</text>
            <text x={w - right} y={height - 6} textAnchor="end" className="fill-mute text-[13px]">{axis(lang, times[0], times[n - 1])[1]}</text>
            {lines.map((l) => <path key={l.name} d={l.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("")} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeDasharray={l.dash ? "6 4" : undefined} />)}
            {ends.map((e) => <text key={e.l.name} x={w - right + 6} y={e.y + 4} className="num fill-ink text-[14px] font-semibold">{usd(lang, e.l.values[n - 1], digits)}</text>)}
            {hover !== null && (
              <g>
                <path d={`M${x(hover)} ${top}V${height - bottom}`} stroke="#988b9f" />
                {lines.map((l) => <circle key={l.name} cx={x(hover)} cy={y(l.values[hover])} r="4.5" fill={l.color} stroke="#130e1a" strokeWidth="2" />)}
              </g>
            )}
          </svg>
        )}
        {hover !== null && w > 0 && (
          <div className="num pointer-events-none absolute top-1 z-10 rounded-md border border-line bg-raised px-3 py-1.5 text-[15px] whitespace-nowrap" style={{ left: Math.max(0, Math.min(w - 190, x(hover) > w / 2 ? x(hover) - 200 : x(hover) + 12)) }}>
            <div className="text-mute">{dateTime(lang, times[hover])}</div>
            {lines.map((l) => <div key={l.name} className="flex justify-between gap-4"><span className="text-soft">{l.name}</span><b>{usd(lang, l.values[hover])}</b></div>)}
          </div>
        )}
        {n < 2 && <p className="m-0 grid h-full place-items-center text-mute">{t("Крива з'явиться після перших циклів бота.", "The curve appears after the bot's first cycles.", "Кривая появится после первых циклов бота.")}</p>}
      </div>
    </div>
  );
}
