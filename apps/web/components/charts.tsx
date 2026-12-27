"use client";

import {
  CandlestickSeries, ColorType, createChart, HistogramSeries, LineSeries, LineStyle, AreaSeries,
  type IChartApi, type ISeriesApi, type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EquityPoint } from "@/lib/demo/engine";
import { dateTime, price as fmtPrice, usd } from "@/lib/format";
import { candles, ema, priceAt, rsi, TF_MS, type Candle, type Timeframe } from "@/lib/market";
import type { Tradable } from "@/lib/tokens";
import { useStore } from "./providers";

const C = { gain: "#35c48d", loss: "#f4687c", violet: "#8f73ff", amber: "#d08a1c", sky: "#1f9fc4", grid: "#221e2f", text: "#918aa6" };
/** The library draws UTC; shifting the stamp shows the viewer's local time. */
const stamp = (ms: number) => Math.floor((ms - new Date(ms).getTimezoneOffset() * 60_000) / 1000) as UTCTimestamp;
const unstamp = (s: number) => s * 1000 + new Date(s * 1000).getTimezoneOffset() * 60_000;

function base(el: HTMLElement, lang: string): IChartApi {
  return createChart(el, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.text, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 12, panes: { separatorColor: "#2c273b", enableResize: false } },
    grid: { vertLines: { visible: false }, horzLines: { color: C.grid } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, rightOffset: 2, minBarSpacing: 0.05 },
    crosshair: { horzLine: { labelBackgroundColor: "#6a4be0" }, vertLine: { labelBackgroundColor: "#6a4be0" } },
    localization: { locale: lang === "uk" ? "uk-UA" : "en-US" },
    handleScroll: { vertTouchDrag: false },
  });
}

export function EquityChart({ points }: { points: EquityPoint[] }) {
  const { lang, t } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<EquityPoint | null>(null);
  const api = useRef<{ chart: IChartApi; value: ISeriesApi<"Area">; net: ISeriesApi<"Line"> } | null>(null);
  const data = useMemo(() => {
    const by = new Map<number, EquityPoint>();
    for (const p of points) by.set(stamp(p.t), p);
    return [...by].sort((a, b) => a[0] - b[0]);
  }, [points]);

  useEffect(() => {
    const chart = base(box.current!, lang);
    chart.applyOptions({ handleScale: false, handleScroll: false, rightPriceScale: { scaleMargins: { top: 0.12, bottom: 0.08 } } });
    const priceFormat = { type: "custom" as const, formatter: (n: number) => usd(lang, n, 0), minMove: 1 };
    const net = chart.addSeries(LineSeries, { color: "#918aa6", lineWidth: 1, lineStyle: LineStyle.Dashed, lineType: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat });
    const value = chart.addSeries(AreaSeries, { lineColor: C.violet, topColor: "rgba(143,115,255,.28)", bottomColor: "rgba(143,115,255,0)", lineWidth: 2, priceLineVisible: false, priceFormat });
    chart.subscribeCrosshairMove((e) => {
      const v = e.seriesData.get(value) as { value: number } | undefined;
      const n = e.seriesData.get(net) as { value: number } | undefined;
      setHover(v && n && e.time ? { t: unstamp(e.time as number), value: v.value, net: n.value } : null);
    });
    api.current = { chart, value, net };
    return () => {
      api.current = null;
      chart.remove();
    };
  }, [lang]);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.value.setData(data.map(([time, p]) => ({ time: time as UTCTimestamp, value: p.value })));
    a.net.setData(data.map(([time, p]) => ({ time: time as UTCTimestamp, value: p.net })));
    a.chart.timeScale().fitContent();
  }, [data, lang]);

  return (
    <div>
      <div className="num mb-2 flex min-h-6 flex-wrap gap-x-5 text-sm text-soft">
        <span><span className="mr-2 inline-block h-0.5 w-4 bg-violet align-middle" />{t("Баланс", "Balance")}{hover && `: ${usd(lang, hover.value)}`}</span>
        <span><span className="mr-2 inline-block w-4 border-t-2 border-dashed border-mute align-middle" />{t("Внесено мінус виведено", "Deposited minus withdrawn")}{hover && `: ${usd(lang, hover.net)}`}</span>
        {hover && <span>{dateTime(lang, hover.t)}</span>}
      </div>
      <div ref={box} className="h-60 sm:h-72" role="img" aria-label={t("Графік балансу сейфа", "Vault balance chart")} />
    </div>
  );
}

export type Overlays = { ema: boolean; rsi: boolean; volume: boolean };
type Bar = { candle: Candle; ema20: number | null; ema50: number | null; rsi: number | null };

function bars(sym: Tradable, tf: Timeframe, now: number): Bar[] {
  const cs = candles(sym, tf, 260, now);
  const closes = cs.map((c) => c.c);
  const [a, b, r] = [ema(closes, 20), ema(closes, 50), rsi(closes)];
  return cs.map((candle, i) => ({ candle, ema20: a[i], ema50: b[i], rsi: r[i] }));
}

export function CandleChart({ sym, tf, show, now, trades }: { sym: Tradable; tf: Timeframe; show: Overlays; now: number; trades?: { price: number; label: string } }) {
  const { lang, t } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const paint = useRef<((b: Bar[], all: boolean) => void) | null>(null);
  const [hover, setHover] = useState<Candle | null>(null);
  const data = useMemo(() => bars(sym, tf, now), [sym, tf, now]);
  const latest = useRef(data);
  latest.current = data;
  const bucket = Math.floor(now / TF_MS[tf]);
  const { ema: showEma, rsi: showRsi, volume: showVolume } = show;
  const entry = trades?.price;
  const entryLabel = trades?.label;

  useEffect(() => {
    const chart = base(box.current!, lang);
    const digits = priceAt(sym, Date.now()) >= 100 ? 2 : 4;
    const priceFormat = { type: "price" as const, precision: digits, minMove: 10 ** -digits };
    const main = chart.addSeries(CandlestickSeries, { upColor: C.gain, downColor: C.loss, wickUpColor: C.gain, wickDownColor: C.loss, borderVisible: false, priceFormat });
    const quiet = { lineWidth: 2 as const, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat };
    const e20 = showEma ? chart.addSeries(LineSeries, { color: C.amber, ...quiet }) : null;
    const e50 = showEma ? chart.addSeries(LineSeries, { color: C.sky, ...quiet }) : null;
    const vol = showVolume ? chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false }) : null;
    vol?.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    const osc = showRsi ? chart.addSeries(LineSeries, { color: C.violet, lineWidth: 2, priceLineVisible: false, priceFormat: { type: "custom", formatter: (n: number) => n.toFixed(0), minMove: 1 }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) }, 1) : null;
    for (const level of [30, 70]) osc?.createPriceLine({ price: level, color: "#4a4460", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
    if (osc) {
      osc.priceScale().applyOptions({ scaleMargins: { top: 0.05, bottom: 0.05 } });
      chart.panes()[0].setStretchFactor(4);
      chart.panes()[1].setStretchFactor(1);
    }
    if (entry) main.createPriceLine({ price: entry, color: C.violet, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: entryLabel ?? "" });

    paint.current = (rows, all) => {
      const time = (b: Bar) => stamp(b.candle.t);
      const ohlc = (b: Bar) => ({ time: time(b), open: b.candle.o, high: b.candle.h, low: b.candle.l, close: b.candle.c });
      const line = (key: "ema20" | "ema50" | "rsi") => (b: Bar) => (b[key] === null ? { time: time(b) } : { time: time(b), value: b[key] as number });
      const volume = (b: Bar) => ({ time: time(b), value: b.candle.v, color: b.candle.c >= b.candle.o ? "rgba(53,196,141,.35)" : "rgba(244,104,124,.35)" });
      if (all) {
        main.setData(rows.map(ohlc));
        e20?.setData(rows.map(line("ema20")));
        e50?.setData(rows.map(line("ema50")));
        osc?.setData(rows.map(line("rsi")));
        vol?.setData(rows.map(volume));
      } else {
        const b = rows[rows.length - 1];
        main.update(ohlc(b));
        e20?.update(line("ema20")(b));
        e50?.update(line("ema50")(b));
        osc?.update(line("rsi")(b));
        vol?.update(volume(b));
      }
    };
    paint.current(latest.current, true);
    chart.timeScale().setVisibleLogicalRange({ from: 260 - (box.current!.clientWidth < 600 ? 60 : 120), to: 262 });
    chart.subscribeCrosshairMove((e) => {
      const b = e.seriesData.get(main) as { open: number; high: number; low: number; close: number } | undefined;
      setHover(b && e.time ? { t: unstamp(e.time as number), o: b.open, h: b.high, l: b.low, c: b.close, v: 0 } : null);
    });
    return () => {
      paint.current = null;
      chart.remove();
    };
  }, [sym, tf, lang, showEma, showRsi, showVolume, entry, entryLabel]);

  const lastBucket = useRef(bucket);
  useEffect(() => {
    const fresh = lastBucket.current !== bucket;
    lastBucket.current = bucket;
    paint.current?.(data, fresh);
  }, [data, bucket]);

  const c = hover ?? data[data.length - 1].candle;
  return (
    <div>
      <div className="num mb-2 flex min-h-6 flex-wrap gap-x-4 text-sm text-soft">
        <span>{dateTime(lang, c.t)}</span>
        {([[t("Відкр.", "O"), c.o], [t("Макс.", "H"), c.h], [t("Мін.", "L"), c.l], [t("Закр.", "C"), c.c]] as const).map(([k, v]) => <span key={k}>{k} <span className="text-ink">{fmtPrice(lang, v)}</span></span>)}
        {showEma && <><span><span className="mr-1.5 inline-block h-0.5 w-4 bg-[#d08a1c] align-middle" />EMA 20</span><span><span className="mr-1.5 inline-block h-0.5 w-4 bg-[#1f9fc4] align-middle" />EMA 50</span></>}
        {showRsi && <span><span className="mr-1.5 inline-block h-0.5 w-4 bg-violet align-middle" />RSI 14</span>}
      </div>
      <div ref={box} className="h-[380px] sm:h-[460px]" role="img" aria-label={t(`Свічковий графік ${sym}`, `${sym} candlestick chart`)} />
    </div>
  );
}

export function Sparkline({ values, up }: { values: number[]; up: boolean }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 100).toFixed(2)} ${(30 - ((v - min) / span) * 28).toFixed(2)}`).join("");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden className={`h-9 w-full ${up ? "text-gain" : "text-loss"}`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
