"use client";

import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, CrosshairMode, HistogramSeries, LineSeries, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type ISeriesPrimitive, type SeriesAttachedParameter, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useMemo, useRef } from "react";
import { TF_MS, type Tf } from "@/lib/client/backend";
import { price as fmt, time as clock, dateTime, day } from "@/lib/format";
import type { Closed, Position } from "@/lib/terminal/engine";
import { ema, macd, rsi, vwap } from "@/lib/terminal/indicators";
import { levels, zones } from "@/lib/terminal/levels";
import { structure } from "@/lib/terminal/structure";
import type { Candle } from "@/lib/terminal/types";
import { useStore } from "./providers";

export type Tools = { ema: boolean; vwap: boolean; rsi: boolean; macd: boolean; ai: boolean; smc: boolean };
export type Idea = { entry: number; stop: number; take: number } | null;

const C = { up: "#3ddc97", down: "#ff6480", peach: "#ffb48c", violet: "#a084ff", ink: "#f3eae0", mute: "#988b9f", line: "#271f32", blue: "#6fb7ff" };
const at = (c: Candle) => (c.t / 1000) as UTCTimestamp;

/** A band with a time starts at that candle; one without spans the whole width. */
type Band = { from: number; to: number; time?: UTCTimestamp; color: string };
/** Price bands painted behind the candles. */
class Bands implements ISeriesPrimitive<Time> {
  private api: SeriesAttachedParameter<Time> | null = null;
  private zones: Band[] = [];
  attached(p: SeriesAttachedParameter<Time>) {
    this.api = p;
  }
  detached() {
    this.api = null;
  }
  set(z: Band[]) {
    this.zones = z;
    this.api?.requestUpdate();
  }
  paneViews() {
    return [{
      zOrder: () => "bottom" as const,
      renderer: () => ({
        draw: (target: { useMediaCoordinateSpace(f: (s: { context: CanvasRenderingContext2D; mediaSize: { width: number } }) => void): void }) =>
          target.useMediaCoordinateSpace(({ context: g, mediaSize }) => {
            for (const z of this.zones) {
              const a = this.api?.series.priceToCoordinate(z.to);
              const b = this.api?.series.priceToCoordinate(z.from);
              if (a == null || b == null) continue;
              const x = z.time === undefined ? 0 : Math.max(0, this.api?.chart.timeScale().timeToCoordinate(z.time) ?? 0);
              g.fillStyle = z.color;
              g.fillRect(x, a, mediaSize.width - x, Math.max(2, b - a));
            }
          }),
      }),
    }];
  }
}

type Parts = {
  chart: IChartApi;
  candles: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  lines: Record<string, ISeriesApi<"Line">>;
  hist: ISeriesApi<"Histogram"> | null;
  bands: Bands;
  marks: ISeriesMarkersPluginApi<Time>;
  priceLines: IPriceLine[];
  shown: string;
  count: number;
};

export function Chart({ id, bars, tf, tools, position, closed, idea }: { id: string; bars: Candle[]; tf: Tf; tools: Tools; position: Position | null; closed: Closed[]; idea: Idea }) {
  const { lang, t } = useStore();
  const host = useRef<HTMLDivElement>(null);
  const parts = useRef<Parts | null>(null);
  const label = useRef(lang);
  label.current = lang;

  useEffect(() => {
    const phone = host.current!.clientWidth < 600;
    const chart = createChart(host.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.mute, fontFamily: '"Fira Sans Condensed", sans-serif', fontSize: 13, panes: { separatorColor: "#352a42", separatorHoverColor: "#a084ff33", enableResize: true }, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: C.line } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#988b9f", labelBackgroundColor: "#6c4ddb" }, horzLine: { color: "#988b9f", labelBackgroundColor: "#6c4ddb" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.06, bottom: 0.2 }, minimumWidth: phone ? 58 : 74 },
      timeScale: { borderVisible: false, timeVisible: true, rightOffset: phone ? 3 : 8, tickMarkFormatter: (x: Time, kind: number) => (kind < 3 ? day(label.current, Number(x) * 1000) : clock(label.current, Number(x) * 1000)) },
      localization: { timeFormatter: (x: Time) => dateTime(label.current, Number(x) * 1000), priceFormatter: (n: number) => (n < 0 ? "−" : "") + fmt(label.current, Math.abs(n)) },
    });
    const candles = chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, wickUpColor: C.up, wickDownColor: C.down, borderVisible: false, priceLineColor: C.ink, priceLineStyle: LineStyle.Dotted });
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: "volume", priceLineVisible: false, lastValueVisible: false, priceFormat: { type: "volume" } });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    const line = (color: string, pane = 0, width: 1 | 2 = 1) => chart.addSeries(LineSeries, { color, lineWidth: width, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
    const lines: Parts["lines"] = {};
    if (tools.ema) Object.assign(lines, { e9: line(C.ink), e21: line(C.violet, 0, 2), e55: line(C.blue, 0, 2) });
    if (tools.vwap) lines.vwap = line(C.peach, 0, 2);
    let pane = 1;
    const own = { priceFormat: { type: "custom" as const, minMove: 0.1, formatter: (n: number) => n.toFixed(0) } };
    if (tools.rsi) {
      lines.rsi = line(C.violet, pane, 2);
      lines.rsi.applyOptions({ ...own, autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) });
      for (const p of [30, 70]) lines.rsi.createPriceLine({ price: p, color: "#4b3d5c", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
      pane++;
    }
    let hist: Parts["hist"] = null;
    if (tools.macd) {
      hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      lines.macd = line(C.ink, pane);
      lines.signal = line(C.peach, pane);
    }
    chart.panes().slice(1).forEach((p) => p.setHeight(phone ? 64 : 84));
    const bands = new Bands();
    candles.attachPrimitive(bands);
    parts.current = { chart, candles, volume, lines, hist, bands, marks: createSeriesMarkers(candles, []), priceLines: [], shown: "", count: 0 };
    return () => {
      parts.current = null;
      chart.remove();
    };
  }, [tools.ema, tools.vwap, tools.rsi, tools.macd]);

  const calc = useMemo(() => {
    const close = bars.map((b) => b.c);
    const m = macd(close);
    return { e9: ema(close, 9), e21: ema(close, 21), e55: ema(close, 55), vwap: vwap(bars, Math.max(12, Math.round(TF_MS["1d"] / TF_MS[tf]))), rsi: rsi(close), macd: m.line, signal: m.signal, hist: m.hist } as Record<string, (number | null)[]>;
  }, [bars, tf]);
  const lastClosed = bars[bars.length - 2]?.t;
  /* Levels come from closed bars, so they do not twitch with every tick. */
  const drawn = useMemo(() => ({ levels: levels(bars.slice(0, -1)), zones: zones(bars.slice(0, -1)), shape: structure(bars.slice(0, -1)) }), [id, tf, lastClosed, bars.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const p = parts.current;
    if (!p || !bars.length) return;
    const key = `${id}:${tf}:${bars[0].t}`;
    const fresh = p.shown !== key || bars.length < p.count || bars.length > p.count + 1;
    const from = fresh ? 0 : Math.max(0, p.count - 1);
    const last = bars[bars.length - 1].c;
    if (p.shown !== key) p.candles.applyOptions({ priceFormat: { type: "custom", minMove: 10 ** (Math.floor(Math.log10(last)) - 4), formatter: (n: number) => (n < 0 ? "−" : "") + fmt(label.current, Math.abs(n)) } });
    const tint = (b: Candle) => (b.c >= b.o ? "#3ddc9744" : "#ff648044");
    const put = <D extends { time: Time }>(s: ISeriesApi<any>, data: D[]) => (fresh ? s.setData(data) : data.forEach((d) => s.update(d)));
    const slice = bars.slice(from);
    put(p.candles, slice.map((b) => ({ time: at(b), open: b.o, high: b.h, low: b.l, close: b.c })));
    put(p.volume, slice.map((b) => ({ time: at(b), value: b.v, color: tint(b) })));
    for (const [name, s] of Object.entries(p.lines)) put(s, slice.map((b, i) => (calc[name][from + i] === null ? { time: at(b) } : { time: at(b), value: calc[name][from + i]! })));
    if (p.hist) put(p.hist, slice.map((b, i) => { const v = calc.hist[from + i]; return v === null ? { time: at(b) } : { time: at(b), value: v, color: v >= 0 ? "#3ddc9788" : "#ff648088" }; }));
    if (p.shown !== key) {
      const wide = host.current!.clientWidth;
      const n = Math.min(bars.length, Math.round(wide / (wide < 600 ? 7 : 8)));
      p.chart.timeScale().setVisibleLogicalRange({ from: bars.length - n, to: bars.length + (wide < 600 ? 3 : 8) });
      p.chart.priceScale("right").applyOptions({ autoScale: true });
    }
    p.shown = key;
    p.count = bars.length;
  }, [bars, calc, id, tf, tools]);

  const lines = position ? { entry: position.entry, stop: position.stop, take: position.take } : idea;
  const [entry, stop, take] = [lines?.entry, lines?.stop, lines?.take];
  useEffect(() => {
    const p = parts.current;
    if (!p) return;
    p.priceLines.forEach((l) => p.candles.removePriceLine(l));
    p.priceLines = [];
    p.bands.set([...(tools.ai ? drawn.zones.map(({ from, to }) => ({ from, to, color: "rgba(255,180,140,.10)" })) : []), ...(tools.smc ? drawn.shape.areas.map((a) => ({ from: a.from, to: a.to, time: (a.t / 1000) as UTCTimestamp, color: a.up ? "rgba(61,220,151,.16)" : "rgba(255,100,128,.16)" })) : [])]);
    const add = (price: number, color: string, title: string, style: LineStyle, width: 1 | 2 = 1) => p.priceLines.push(p.candles.createPriceLine({ price, color, title, lineStyle: style, lineWidth: width, axisLabelVisible: width === 2 }));
    if (tools.ai) drawn.levels.forEach((l) => add(l.price, "#ffb48c99", t(`рівень ×${l.touches}`, `level ×${l.touches}`, `уровень ×${l.touches}`), LineStyle.Dotted));
    if (entry && stop && take && (position || tools.ai)) {
      const plan = position ? "" : t("ідея: ", "idea: ", "идея: ");
      const style = position ? LineStyle.Solid : LineStyle.Dashed;
      add(entry, C.peach, plan + t("вхід", "entry", "вход"), style, 2);
      add(stop, C.down, plan + "stop-loss", style, 2);
      add(take, C.up, plan + "take-profit", style, 2);
    }
  }, [drawn, entry, stop, take, !!position, tools, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = bars[0]?.t ?? 0;
  useEffect(() => {
    const p = parts.current;
    if (!p) return;
    const slot = (x: number) => (Math.floor(x / TF_MS[tf]) * (TF_MS[tf] / 1000)) as UTCTimestamp;
    const all = [...closed.flatMap((c) => [{ t: c.openedAt, buy: true }, { t: c.closedAt, buy: false, gain: c.pnl >= 0 }]), ...(position ? [{ t: position.openedAt, buy: true }] : [])].filter((m) => m.t >= first).sort((a, b) => a.t - b.t);
    const trades: SeriesMarker<Time>[] = all.map((m) => ({ time: slot(m.t), position: m.buy ? "belowBar" : "aboveBar", shape: m.buy ? "arrowUp" : "arrowDown", color: m.buy ? C.peach : "gain" in m && m.gain ? C.up : C.down, text: m.buy ? t("купівля", "buy", "покупка") : t("продаж", "sell", "продажа") }));
    const shape: SeriesMarker<Time>[] = tools.smc ? drawn.shape.breaks.map((b) => ({ time: (b.t / 1000) as UTCTimestamp, position: b.up ? "aboveBar" : "belowBar", shape: "circle", size: 0.5, color: b.up ? C.up : C.down, text: b.turn ? "CHoCH" : "BOS" })) : [];
    p.marks.setMarkers([...trades, ...shape].sort((a, b) => Number(a.time) - Number(b.time)));
  }, [drawn, closed, position, tf, tools, first, t]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="absolute inset-0" data-testid="chart" role="img" aria-label={t("Свічковий графік з об'ємом та індикаторами", "Candlestick chart with volume and indicators", "Свечной график с объёмом и индикаторами")} />;
}
