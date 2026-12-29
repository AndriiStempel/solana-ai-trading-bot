"use client";

import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, HistogramSeries, LineSeries, LineStyle, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";
import { price, signedPct, usd, utcDay, utcTime } from "@/lib/format";
import { analyzeMarket } from "@/lib/terminal/analyst";
import type { CrossingTrade } from "@/lib/terminal/engine";
import type { Candle } from "@/lib/terminal/types";
import { useStore } from "./providers";
import { cx, tone } from "./ui";

type Run = { total: number; trades: number; wins: number; drawdown: number };
type Runs = { from: number; to: number; hold: number; main: Run; whole: Run; every: Run };
type Data = Runs & { long: Runs; trades: CrossingTrade[]; candles: [number, number, number, number, number, number][] };

const C = { up: "#3ddc97", down: "#ff6480", violet: "#a084ff", ink: "#f3eae0", mute: "#988b9f", line: "#271f32" };
const at = (t: number) => (t / 1000) as UTCTimestamp;

function Prices({ data }: { data: Data }) {
  const { lang, t } = useStore();
  const host = useRef<HTMLDivElement>(null);
  const bars = useMemo<Candle[]>(() => data.candles.map(([s, o, h, l, c, v]) => ({ t: s * 1000, o, h, l, c, v })), [data]);
  useEffect(() => {
    const phone = host.current!.clientWidth < 600;
    const chart = createChart(host.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.mute, fontFamily: '"Fira Sans Condensed", sans-serif', fontSize: 13, panes: { separatorColor: "#352a42", enableResize: false } },
      grid: { vertLines: { visible: false }, horzLines: { color: C.line } },
      crosshair: { vertLine: { color: C.mute, labelBackgroundColor: "#6c4ddb" }, horzLine: { color: C.mute, labelBackgroundColor: "#6c4ddb" } },
      rightPriceScale: { borderVisible: false, minimumWidth: phone ? 52 : 64 },
      timeScale: { borderVisible: false, timeVisible: true, minBarSpacing: 0.1, tickMarkFormatter: (x: Time, kind: number) => (kind < 3 ? utcDay(lang, Number(x) * 1000) : utcTime(lang, Number(x) * 1000).split(" ").at(-1)!) },
      localization: { timeFormatter: (x: Time) => utcTime(lang, Number(x) * 1000), priceFormatter: (n: number) => price(lang, n) },
      /* The page scrolls past the chart; the wheel zooms only with a pinch. */
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
    });
    /* Violet candles leave green and red to the trades. */
    const candles = chart.addSeries(CandlestickSeries, { upColor: C.violet, wickUpColor: C.violet, downColor: "#54456d", wickDownColor: "#54456d", borderVisible: false, priceLineVisible: false });
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: "volume", priceLineVisible: false, lastValueVisible: false, priceFormat: { type: "volume" }, color: "#a084ff33" });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    const line = (color: string, pane = 0) => chart.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
    const [fast, slow, strength] = [line(C.ink), line("#6fb7ff"), line(C.violet, 1)];
    strength.applyOptions({ priceFormat: { type: "custom", minMove: 0.1, formatter: (n: number) => n.toFixed(0) }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) });
    for (const p of [70, 75]) strength.createPriceLine({ price: p, color: "#4b3d5c", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
    const read = analyzeMarket(bars);
    const put = (key: "ema9" | "ema21" | "rsi") => read.map((r) => (r[key] === null ? { time: at(r.t) } : { time: at(r.t), value: r[key]! }));
    candles.setData(bars.map((b) => ({ time: at(b.t), open: b.o, high: b.h, low: b.l, close: b.c })));
    volume.setData(bars.map((b) => ({ time: at(b.t), value: b.v })));
    fast.setData(put("ema9"));
    slow.setData(put("ema21"));
    strength.setData(put("rsi"));
    const marks: SeriesMarker<Time>[] = data.trades.flatMap((x) => [
      { time: at(x.openedAt), position: "belowBar" as const, shape: "arrowUp" as const, color: C.up },
      ...(x.reason === "open" ? [] : [{ time: at(x.closedAt), position: "aboveBar" as const, shape: "arrowDown" as const, color: C.down }]),
    ]);
    createSeriesMarkers(candles, marks.sort((a, b) => Number(a.time) - Number(b.time)));
    chart.panes()[1]?.setHeight(phone ? 64 : 84);
    chart.timeScale().setVisibleRange({ from: at(data.from), to: at(bars[bars.length - 1].t) });
    return () => chart.remove();
  }, [bars, data, lang, t]);
  return <div className="relative h-[360px] sm:h-[460px]"><div ref={host} className="absolute inset-0" role="img" aria-label={t("Графік SOL/USDC з купівлями та продажами", "SOL/USDC chart with buys and sells", "График SOL/USDC с покупками и продажами")} /></div>;
}

/** Andrii's EMA 9 rules on real SOL candles, whatever they gave. Rules and choices: checks/crossing-plan.md. */
export function Crossing() {
  const { t, lang, framed } = useStore();
  const [x, setX] = useState<Data | "failed" | null>(null);
  useEffect(() => {
    if (framed) return;
    let on = true;
    fetch("/crossing.json").then((r) => (r.ok ? r.json() : Promise.reject())).then((v: Data) => on && setX(v)).catch(() => on && setX("failed"));
    return () => void (on = false);
  }, [framed]);
  if (framed) return null;
  const pct = (n: number, digits = 2) => signedPct(lang, n, digits);
  const status: Record<CrossingTrade["reason"], string> = { take: "Take-profit", stop: "Stop-loss", signal: t("За сигналом", "By signal", "По сигналу"), open: t("Відкрита", "Open", "Открыта") };
  return (
    <section className="mt-5 rounded-xl bg-panel p-4 sm:p-6" data-testid="crossing">
      <h2 className="m-0 text-lg">{t("Перетин EMA 9 на SOL/USDC", "EMA 9 crossing on SOL/USDC", "Пересечение EMA 9 на SOL/USDC")}</h2>
      <p className="mb-0 mt-1 max-w-[85ch] text-soft">{t("Купівля: ціна перетинає EMA 9 знизу вгору, RSI нижче 70, об'єм вищий за середній за 20 свічок. Stop-loss 3%, take-profit 6%. Сигнал на продаж закриває угоду, поки вона не в плюсі.", "Buy: the price crosses EMA 9 from below, RSI is under 70 and volume is above its 20-candle average. Stop-loss 3%, take-profit 6%. A sell signal closes a trade that is not in profit.", "Покупка: цена пересекает EMA 9 снизу вверх, RSI ниже 70, объём выше среднего за 20 свечей. Stop-loss 3%, take-profit 6%. Сигнал на продажу закрывает сделку, пока она не в плюсе.")}</p>
      {x === "failed" ? <p className="mb-0 mt-4 text-mute">{t("Дані не завантажилися. Оновіть сторінку.", "The data did not load. Refresh the page.", "Данные не загрузились. Обновите страницу.")}</p>
        : !x ? <p className="mb-0 mt-4 text-mute" role="status">{t("Завантажую…", "Loading…", "Загружаю…")}</p>
        : (
          <>
            <dl className="num my-5 flex flex-wrap gap-x-10 gap-y-3">
              {([
                [t("$100 стали", "$100 became", "$100 стали"), usd(lang, 100 * (1 + x.main.total)), ""],
                [t("Разом", "Total", "Итого"), pct(x.main.total), tone(x.main.total)],
                [t("Угод у плюс", "Trades won", "Сделок в плюс"), t(`${x.main.wins} з ${x.main.trades}`, `${x.main.wins} of ${x.main.trades}`, `${x.main.wins} из ${x.main.trades}`), ""],
                [t("Тримати SOL", "Hold SOL", "Держать SOL"), pct(x.hold), tone(x.hold)],
              ] as const).map(([k, v, c]) => <div key={k}><dt className="text-[15px] text-soft">{k}</dt><dd className={cx("display m-0 text-2xl", c)}>{v}</dd></div>)}
            </dl>
            <p className="num mb-4 mt-0 text-ink">{t(`Ті самі правила, січень 2025 – листопад 2026: ${pct(x.long.main.total, 0)} за ${x.long.main.trades} угод, SOL ${pct(x.long.hold, 0)}.`, `The same rules, January 2025 – November 2026: ${pct(x.long.main.total, 0)} over ${x.long.main.trades} trades, SOL ${pct(x.long.hold, 0)}.`, `Те же правила, январь 2025 – ноябрь 2026: ${pct(x.long.main.total, 0)} за ${x.long.main.trades} сделок, SOL ${pct(x.long.hold, 0)}.`)}</p>
            <Prices data={x} />
            <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-[15px] text-soft">
              {([[C.up, t("▲ купівля", "▲ buy", "▲ покупка")], [C.down, t("▼ продаж", "▼ sell", "▼ продажа")], [C.ink, "━ EMA 9"], ["#6fb7ff", "━ EMA 21"], [C.violet, t("━ RSI 14, внизу", "━ RSI 14, below", "━ RSI 14, внизу")]] as const).map(([color, text]) => <li key={text}><span aria-hidden style={{ color }}>{text[0]}</span>{text.slice(1)}</li>)}
            </ul>
            <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label={t("Угоди", "Trades", "Сделки")}>
              <table className="num w-full border-collapse text-left text-[13px] sm:text-base">
                <thead className="text-[13px] text-mute sm:text-[15px]"><tr>{[t("Дата, UTC", "Date, UTC", "Дата, UTC"), t("Пара", "Pair", "Пара"), t("Ціна входу", "Entry price", "Цена входа"), t("Ціна виходу", "Exit price", "Цена выхода"), "PnL %", t("Статус", "Status", "Статус")].map((h, i) => <th key={h} className={cx("border-b border-line py-2 pr-2 align-bottom font-normal last:pr-0 sm:pr-4", i > 1 && i < 5 && "text-right")}>{h}</th>)}</tr></thead>
                <tbody>
                  {x.trades.map((d) => (
                    <tr key={d.openedAt} className="border-b border-line">
                      <td className="py-2 pr-2 last:pr-0 sm:pr-4">{utcTime(lang, d.openedAt)}</td><td className="py-2 pr-2 last:pr-0 sm:pr-4">SOL/USDC</td>
                      <td className="py-2 pr-2 last:pr-0 sm:pr-4 text-right">{usd(lang, d.entry)}</td><td className="py-2 pr-2 last:pr-0 sm:pr-4 text-right">{usd(lang, d.exit)}</td>
                      <td className={cx("py-2 pr-2 last:pr-0 sm:pr-4 text-right font-semibold", tone(d.pnl))}>{pct(d.pnl)}</td><td className="py-2 pr-2 last:pr-0 sm:pr-4 text-soft">{status[d.reason]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="num mb-0 mt-4 max-w-[95ch] text-[15px] text-mute">{t(
              `Реальні 15-хвилинні свічки GeckoTerminal, ${utcDay(lang, x.from)} – ${utcDay(lang, x.to - 1)}. Угода займає 10% рахунку, комісія 0,1% і $0,0005 на кожному боці. Сигнал береться із закритої свічки, купівля за відкриттям наступної. Відкриту угоду пораховано за останньою ціною. Якби в кожну угоду йшов увесь рахунок: ${pct(x.whole.total)} за ці дні і ${pct(x.long.whole.total, 0)} на довгому періоді. Якби кожен сигнал на продаж закривав угоду: ${pct(x.every.total)}. Довгий період пораховано на SOL/USDT з архіву Binance. Бот на сайті цих правил не використовує. Минулий результат не гарантує прибутку.`,
              `Real 15-minute candles from GeckoTerminal, ${utcDay(lang, x.from)} – ${utcDay(lang, x.to - 1)}. A trade takes 10% of the account; costs are 0.1% and $0.0005 on each side. A signal comes from a closed candle and is filled at the next open. The open trade is valued at the last price. With the whole account in every trade: ${pct(x.whole.total)} over these days and ${pct(x.long.whole.total, 0)} over the long period. With every sell signal closing the trade: ${pct(x.every.total)}. The long period uses SOL/USDT from the Binance archive. The bot on this site does not use these rules. Past results do not guarantee profit.`,
              `Реальные 15-минутные свечи GeckoTerminal, ${utcDay(lang, x.from)} – ${utcDay(lang, x.to - 1)}. Сделка занимает 10% счёта, комиссия 0,1% и $0,0005 на каждой стороне. Сигнал берётся из закрытой свечи, покупка по открытию следующей. Открытая сделка посчитана по последней цене. Если бы в каждую сделку шёл весь счёт: ${pct(x.whole.total)} за эти дни и ${pct(x.long.whole.total, 0)} на длинном периоде. Если бы каждый сигнал на продажу закрывал сделку: ${pct(x.every.total)}. Длинный период посчитан на SOL/USDT из архива Binance. Бот на сайте эти правила не использует. Прошлый результат не гарантирует прибыли.`)}</p>
          </>
        )}
    </section>
  );
}
