"use client";

import { ArrowUpDown, Radar, Search, Sparkles, TriangleAlert } from "lucide-react";
import { memo, useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import type { Tf, View } from "@/lib/client/backend";
import { ReplayBackend } from "@/lib/client/replay";
import { compact, dateTime, num, price, signedPct, time, usd, type Lang } from "@/lib/format";
import { STALE_MS } from "@/lib/terminal/engine";
import { impact, ladder } from "@/lib/terminal/fills";
import { REBOUND } from "@/lib/terminal/rules";
import { calls } from "@/lib/terminal/analyst";
import { reasons } from "@/lib/terminal/signals";
import { structure } from "@/lib/terminal/structure";
import { blockText, phaseText, reasonText, regimeText } from "@/lib/terminal/text";
import type { Row } from "@/lib/terminal/world";
import { summary } from "@/lib/terminal/overview";
import { BookView } from "./book";
import { Chart, type Tools } from "./chart";
import { Core } from "./core";
import { TimeChart } from "./equity";
import { Deals, DecisionRow, Journal, Positions, Stats } from "./lists";
import { Divider, usePanels } from "./panels";
import { useStore, type PhoneTab } from "./providers";
import { AccountBar, ScanLog } from "./scanner";
import { viewMarket } from "./tx-dialogs";
import { Button, cx, Empty, Skeleton, Tabs, tone } from "./ui";

const stale = (r: Row, now: number) => r.at > 0 && now - r.at > STALE_MS;

function Spark({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 3) return <span className="w-12" />;
  const lo = Math.min(...values);
  const k = 20 / (Math.max(...values) - lo || 1);
  return <svg width="48" height="24" aria-hidden><polyline points={values.map((v, i) => `${((i * 48) / (values.length - 1)).toFixed(1)},${(22 - (v - lo) * k).toFixed(1)}`).join(" ")} fill="none" stroke={up ? "#3ddc97" : "#ff6480"} strokeWidth="1.5" /></svg>;
}

const PairRow = memo(function PairRow({ r, on, old, lang, label, pick }: { r: Row; on: boolean; old: boolean; lang: Lang; label: string; pick: (m: string) => void }) {
  const up = r.ch24h >= 0;
  return (
    <li className="[contain-intrinsic-size:auto_46px] [content-visibility:auto]">
      <button type="button" aria-pressed={on} title={label} onClick={() => pick(r.mint)} className={cx("num grid h-[46px] w-full grid-cols-[30px_minmax(0,1fr)_48px_minmax(76px,auto)] items-center gap-2 px-3 text-left", on ? "bg-violet-deep" : "hover:bg-panel")}>
        <span className={cx("text-center font-semibold", r.score === null ? "text-mute" : r.block ? "text-mute" : r.score >= 72 ? "rounded bg-peach py-0.5 text-bg" : r.score >= 62 ? "text-peach" : "text-soft")}>{r.score ?? "·"}</span>
        <span className="min-w-0 leading-tight"><b className="block truncate">{r.sym}</b><span className="text-sm text-mute">{compact(lang, r.vol24h)}</span></span>
        <Spark values={r.spark} up={up} />
        <span className="text-right leading-tight"><span className={cx("block", old && "text-warn")}>{price(lang, r.price)}</span><span className={cx("text-sm", up ? "text-gain" : "text-loss")}>{signedPct(lang, r.ch24h)}</span></span>
      </button>
    </li>
  );
}, (a, b) => a.on === b.on && a.old === b.old && a.lang === b.lang && a.r.price === b.r.price && a.r.score === b.r.score && a.r.vol24h === b.r.vol24h && a.r.spark.length === b.r.spark.length);

type Sort = "vol24h" | "score" | "ch24h";
export function Pairs({ view, className }: { view: View; className?: string }) {
  const { t, lang, pick, setPick, setTab, setRadar } = useStore();
  const [text, setText] = useState("");
  const [sort, setSort] = useState<Sort>("score");
  const [down, setDown] = useState(true);
  const q = useDeferredValue(text.trim().toLowerCase());
  const rows = useMemo(() => {
    const found = view.rows.filter((r) => !q || r.sym.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.mint.toLowerCase() === q);
    const key = (r: Row) => (sort === "score" ? (r.score === null ? -1 : r.block ? r.score / 1000 : r.score) : r[sort]);
    return [...found].sort((a, b) => (down ? key(b) - key(a) : key(a) - key(b)));
  }, [view.rows, q, sort, down]);
  const go = useMemo(() => (m: string) => (setPick(m), setTab("chart"), setRadar(false)), [setPick, setTab, setRadar]);
  const head = (k: Sort, name: string) => <button type="button" aria-pressed={sort === k} onClick={() => (sort === k ? setDown(!down) : (setSort(k), setDown(true)))} className={cx("flex min-h-9 items-center gap-1 text-[15px]", sort === k ? "font-semibold text-ink" : "text-mute hover:text-ink")}>{name}{sort === k && <ArrowUpDown size={13} aria-hidden />}</button>;
  return (
    <section aria-label={t("Торгові пари", "Trading pairs", "Торговые пары")} className={cx("flex min-h-0 flex-col", className)}>
      <label className="flex items-center gap-2 border-b border-line px-3"><Search size={17} className="text-mute" aria-hidden /><input id="search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t(`Пошук серед ${view.rows.length} пар`, `Search ${view.rows.length} pairs`, `Поиск среди ${view.rows.length} пар`)} aria-label={t("Пошук пари", "Search pairs", "Поиск пары")} className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-mute" /></label>
      <div className="flex justify-between border-b border-line px-3">{head("score", t("Оцінка", "Score", "Оценка"))}{head("vol24h", t("Об'єм", "Volume", "Объём"))}{head("ch24h", t("24 год", "24h", "24 ч"))}</div>
      <ul className="thin-bar m-0 min-h-0 flex-1 list-none overflow-y-auto p-0" data-testid="pairs">
        {rows.map((r) => <PairRow key={r.mint} r={r} on={r.mint === pick} old={stale(r, view.now)} lang={lang} pick={go} label={r.block ? blockText(t, r.block) : r.name} />)}
        {!rows.length && <Empty>{t("Такої пари немає серед 200 найбільших.", "No such pair among the top 200.", "Такой пары нет среди 200 крупнейших.")}</Empty>}
      </ul>
    </section>
  );
}

function Tape({ row }: { row: Row }) {
  const { t, lang, backend, view } = useStore();
  const list = backend!.trades(row.mint);
  if (!list) return <Skeleton className="m-4 h-40" />;
  if (!list.length) return <Empty>{view!.mode === "live" ? t("Угод у цьому пулі поки немає.", "No trades in this pool yet.", "Сделок в этом пуле пока нет.") : t("Для цієї пари стрічку угод не записано.", "No trade tape was recorded for this pair.", "Для этой пары лента сделок не записана.")}</Empty>;
  return (
    <>
      {view!.mode === "replay" && <p className="m-0 px-4 pt-2 text-sm text-mute">{t(`Знято ${dateTime(lang, list[0].t)}, після кінця запису.`, `Captured ${dateTime(lang, list[0].t)}, after the recording ends.`, `Снято ${dateTime(lang, list[0].t)}, после конца записи.`)}</p>}
      <table className="num w-full border-collapse"><thead className="text-left text-sm text-mute"><tr><th className="px-4 py-1.5 font-medium">{t("Час", "Time", "Время")}</th><th className="font-medium">{t("Ціна", "Price", "Цена")}</th><th className="px-4 text-right font-medium">{t("Сума", "Value", "Сумма")}</th></tr></thead>
        <tbody>{list.slice(0, 40).map((x) => <tr key={x.id}><td className="px-4 py-0.5 text-mute">{time(lang, x.t, true)}</td><td className={x.side === "buy" ? "text-gain" : "text-loss"}><span className="sr-only">{x.side === "buy" ? t("купівля", "buy", "покупка") : t("продаж", "sell", "продажа")} </span>{price(lang, x.price)}</td><td className={cx("px-4 text-right", x.usd >= 1000 && "font-bold")}>{usd(lang, x.usd, x.usd < 100 ? 2 : 0)}</td></tr>)}</tbody></table>
    </>
  );
}

function DepthView({ row }: { row: Row }) {
  const { t, lang, backend, view } = useStore();
  const [size, setSize] = useState(1_000);
  const d = backend!.depth(row.mint);
  const sides = useMemo(() => ({ asks: ladder(d, row.liq, "buy", 6), bids: ladder(d, row.liq, "sell", 6) }), [d, row.liq]);
  if (!d) return view!.mode === "live" ? <Skeleton className="m-4 h-56" /> : <Empty>{t("Глибину для цієї пари не записано.", "Depth was not recorded for this pair.", "Глубина для этой пары не записана.")}</Empty>;
  const max = Math.max(1, ...sides.asks.map((x) => x.usd), ...sides.bids.map((x) => x.usd));
  const spread = impact(d, "buy", 100, row.liq) + impact(d, "sell", 100, row.liq);
  const [a, b] = [sides.asks[3].usd, sides.bids[3].usd];
  const share = a + b > 0 ? b / (a + b) : 0.5;
  const line = (x: { move: number; usd: number }, buy: boolean) => (
    <div key={x.move} className="relative grid grid-cols-[1fr_auto_1fr] px-4 py-[3px]">
      <span className={cx("absolute inset-y-px right-0", buy ? "bg-loss-deep" : "bg-gain-deep")} style={{ width: `${Math.sqrt(x.usd / max) * 100}%` }} />
      <span className={cx("relative", buy ? "text-loss" : "text-gain")}>{price(lang, row.price * (1 + (buy ? x.move : -x.move)))}</span><span className="relative text-mute">{signedPct(lang, buy ? x.move : -x.move)}</span><span className="relative text-right">{x.usd < 1 ? "0" : compact(lang, x.usd)}</span>
    </div>
  );
  return (
    <div className="num pb-4">
      <p className="m-0 px-4 py-2 text-sm text-mute">{t("Скільки доларів зсуне ціну на цю відстань. Пораховано з котирувань Jupiter, це не заявки в стакані.", "Dollars needed to move the price this far. Computed from Jupiter quotes; these are not order book orders.", "Сколько долларов сдвинет цену на это расстояние. Посчитано по котировкам Jupiter, это не заявки в стакане.")}{view!.mode === "replay" && ` ${t("Знято", "Captured", "Снято")} ${dateTime(lang, d.t)}.`}</p>
      {[...sides.asks].reverse().map((x) => line(x, true))}
      <div className="my-1 flex items-baseline justify-between border-y border-line px-4 py-1.5"><b className="text-xl">{price(lang, row.price)}</b><span className="text-soft">{t("спред", "spread", "спред")} {signedPct(lang, spread).replace("+", "")}</span></div>
      {sides.bids.map((x) => line(x, false))}
      <div className="px-4 pt-3">
        <div className="flex justify-between text-[15px]"><span className="text-gain">{t("попит", "bids", "спрос")} {Math.round(share * 100)}%</span><span className="text-loss">{t("пропозиція", "asks", "предложение")} {100 - Math.round(share * 100)}%</span></div>
        <div className="mt-1 flex h-1.5 gap-0.5" aria-hidden><span className="rounded-full bg-gain" style={{ width: `${share * 100}%` }} /><span className="flex-1 rounded-full bg-loss" /></div>
        <label className="mt-3 flex items-center justify-between gap-3"><span className="text-soft">{t("Вплив угоди на", "Impact of a trade of", "Влияние сделки на")}</span><select id="impact" value={size} onChange={(e) => setSize(Number(e.target.value))} className="h-10 rounded-md bg-raised px-2 text-base">{[100, 1_000, 5_000, 10_000].map((n) => <option key={n} value={n}>{usd(lang, n, 0)}</option>)}</select></label>
        <p className="m-0 mt-1 flex justify-between"><span>{t("купівля", "buy", "покупка")} <b>{signedPct(lang, impact(d, "buy", size, row.liq))}</b></span><span>{t("продаж", "sell", "продажа")} <b>{signedPct(lang, -impact(d, "sell", size, row.liq))}</b></span></p>
      </div>
    </div>
  );
}

/** Market structure in words, from the same 15-minute candles the bot reads. */
function Shape({ row }: { row: Row }) {
  const { t, lang, backend } = useStore();
  const bars = backend!.candles(row.mint, "15m");
  const last = bars?.at(-2)?.t;
  const s = useMemo(() => (bars && bars.length > 40 ? structure(bars.slice(0, -1)) : null), [row.mint, last, bars?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || s.up === null) return null;
  const turn = s.breaks.at(-1)!;
  const near = (up: boolean) => s.areas.find((a) => a.up === up);
  const zone = (up: boolean) => { const a = near(up); return a ? `${price(lang, a.from)} – ${price(lang, a.to)}` : t("немає", "none", "нет"); };
  return (
    <div className="mt-3 border-t border-line pt-3">
      <h3 className="m-0 text-[17px]">{t("Структура ринку", "Market structure", "Структура рынка")}</h3>
      <p className="my-1"><b className={s.up ? "text-gain" : "text-loss"}>{s.up ? t("Зростання", "Rising", "Рост") : t("Падіння", "Falling", "Падение")}.</b> {turn.turn ? t(`Розворот (CHoCH) на ${price(lang, turn.price)}, ${dateTime(lang, turn.t)}.`, `Change of character (CHoCH) at ${price(lang, turn.price)}, ${dateTime(lang, turn.t)}.`, `Разворот (CHoCH) на ${price(lang, turn.price)}, ${dateTime(lang, turn.t)}.`) : t(`Продовження (BOS) на ${price(lang, turn.price)}, ${dateTime(lang, turn.t)}.`, `Continuation (BOS) at ${price(lang, turn.price)}, ${dateTime(lang, turn.t)}.`, `Продолжение (BOS) на ${price(lang, turn.price)}, ${dateTime(lang, turn.t)}.`)}{s.sweep && ` ${s.sweep.up ? t("Недавно зняли ліквідність над максимумом: пробій не втримався.", "Liquidity above a high was swept recently: the break did not hold.", "Недавно сняли ликвидность над максимумом: пробой не удержался.") : t("Недавно зняли ліквідність під мінімумом: пробій не втримався.", "Liquidity below a low was swept recently: the break did not hold.", "Недавно сняли ликвидность под минимумом: пробой не удержался.")}`}</p>
      <dl className="num m-0">{[[t("Зона попиту", "Demand zone", "Зона спроса"), zone(true)], [t("Зона пропозиції", "Supply zone", "Зона предложения"), zone(false)], ...(s.place === null ? [] : [[t("Місце в діапазоні", "Place in the range", "Место в диапазоне"), `${Math.round(s.place * 100)}%, ${s.place > 0.5 ? t("дорого", "premium", "дорого") : t("дешево", "discount", "дёшево")}`]])].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-mute">{k}</dt><dd className="m-0 text-right font-semibold">{v}</dd></div>)}</dl>
      <p className="mb-0 mt-1 text-sm text-mute">{t("Для вашого аналізу. На рішення бота не впливає.", "For your own analysis. The bot's decisions do not use it.", "Для вашего анализа. На решения бота не влияет.")}</p>
    </div>
  );
}

function Mind({ view, row }: { view: View; row: Row }) {
  const { t, lang, ask, backend, say } = useStore();
  const [asking, setAsking] = useState(false);
  const { state, phase } = view;
  const strong = view.rows.filter((r) => !r.block && !!r.f && calls(r.f, state.limits)).length;
  const last = state.decisions.find((d) => d.mint === row.mint);
  const f = row.f;
  const tradable = view.rows.filter((r) => !r.block).length;
  const rated = view.rows.filter((r) => !r.block && r.f && (state.limits.style !== "rebound" || r.f.drop !== null)).length;
  const sentence = {
    off: state.vault ? t("Нових угод не буде, доки ви не запустите бота.", "No new trades until you start the bot.", "Новых сделок не будет, пока вы не запустите бота.") : t("Задайте стартовий баланс, щоб почати.", "Set a starting balance to begin.", "Задайте стартовый баланс, чтобы начать."),
    wait: t(`Серія збитків. Нові угоди після ${time(lang, state.pausedUntil)}.`, `A pause set by the rules. New trades after ${time(lang, state.pausedUntil)}.`, `Пауза по правилам. Новые сделки после ${time(lang, state.pausedUntil)}.`),
    scan: state.limits.style === "scan" && view.scan ? t(`Перевіряю монети одну за одною. Відкрито позицій: ${state.positions.length} з ${state.limits.maxPositions}.`, `Checking coins one after another. Open positions: ${state.positions.length} of ${state.limits.maxPositions}.`, `Проверяю монеты одну за другой. Открыто позиций: ${state.positions.length} из ${state.limits.maxPositions}.`) : t(`Переглядаю пари, для яких уже є свічки: ${rated} з ${tradable}. Сигналів для входу: ${strong}.`, `Going through the pairs with loaded candles: ${rated} of ${tradable}. Entry signals: ${strong}.`, `Просматриваю пары, для которых уже есть свечи: ${rated} из ${tradable}. Сигналов для входа: ${strong}.`),
    think: t("Зважую найкращих кандидатів і перевіряю ризик.", "Weighing the best candidates and checking risk.", "Взвешиваю лучших кандидатов и проверяю риск."),
    hold: t(`Стежу за стопами: відкрито ${state.positions.length}.`, `Watching stops: ${state.positions.length} open.`, `Слежу за стопами: открыто ${state.positions.length}.`),
  }[phase];
  const claude = async () => {
    setAsking(true);
    try {
      const n = await (backend as ReplayBackend).ask(lang, ask!);
      say("plain", n ? t("Claude відповів. Рішення вже в журналі.", "Claude answered. The decisions are in the journal.", "Claude ответил. Решения уже в журнале.") : t("Зараз немає кандидатів для аналізу. Спробуйте за кілька хвилин запису.", "There are no candidates right now. Try again a few recorded minutes later.", "Сейчас нет кандидатов для анализа. Попробуйте через несколько минут записи."));
    } catch {
      say("loss", t("Claude не відповів. Угод не було, бот продовжує за правилами.", "Claude did not answer. No trades were made; the bot continues on rules.", "Claude не ответил. Сделок не было, бот продолжает по правилам."));
    }
    setAsking(false);
  };
  return (
    <div className="px-4 pb-4">
      <h2 className="m-0 text-[17px] text-peach" aria-live="polite" data-testid="phase">{phaseText(t, phase)}</h2>
      <p className="mb-0 mt-1 min-h-[2.9em] text-soft">{sentence}</p>
      <ScanLog view={view} />
      {ask && backend instanceof ReplayBackend && <Button look="ai" className="mt-2 w-full" disabled={asking || !state.running} onClick={() => void claude()}><Sparkles size={18} aria-hidden />{asking ? t("Claude думає…", "Claude is thinking…", "Claude думает…") : t("Запитати Claude зараз", "Ask Claude now", "Спросить Claude сейчас")}</Button>}
      <div className="mt-3 border-t border-line pt-3">
        <div className="flex items-baseline justify-between gap-3"><h3 className="m-0 min-w-0 truncate text-lg">{t(`Що бот бачить у ${row.sym}`, `What the bot sees in ${row.sym}`, `Что бот видит в ${row.sym}`)}</h3><span className="num display text-2xl">{row.score ?? "·"}</span></div>
        {f ? (
          <>
            <p className="my-1"><b className="text-peach">{regimeText(t, f.regime)}.</b> {reasons(f).map((c) => reasonText(t, c)).join(", ")}</p>
            <dl className="num m-0 grid grid-cols-2 gap-x-6">{([["RSI", Math.round(f.rsi)], ["ATR", signedPct(lang, f.atr).replace("+", "")], [t("Об'єм", "Volume", "Объём"), `×${num(lang, f.volume, 1)}`], ["VWAP", signedPct(lang, f.vwapGap * f.atr)]] as [string, ReactNode][]).map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-mute">{k}</dt><dd className="m-0 font-semibold">{v}</dd></div>)}</dl>
          </>
        ) : <p className="my-1 text-mute">{t("Історія свічок ще завантажується, оцінки немає.", "Candle history is still loading, so there is no score.", "История свечей ещё загружается, оценки нет.")}</p>}
        {f && state.limits.style === "rebound" && <p className="mb-0 mt-2">{f.drop === null ? t("Для стилю «Відскок» ще замало історії цієї пари.", "Too little history of this pair for the rebound style yet.", "Для стиля «Отскок» пока мало истории этой пары.") : t(`Рух за 4 години: ${num(lang, f.drop, 1)} звичайного. Бот купує від −${REBOUND.drop}, одразу після закриття години.`, `Move over 4 hours: ${num(lang, f.drop, 1)} of the usual. The bot buys from −${REBOUND.drop}, right after the hour closes.`, `Движение за 4 часа: ${num(lang, f.drop, 1)} обычного. Бот покупает от −${REBOUND.drop}, сразу после закрытия часа.`)}</p>}
        <Shape row={row} />
        {row.block && <p className="mb-0 mt-2 flex gap-2 text-warn"><TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden />{blockText(t, row.block)}. {t("Бот цю пару не торгує.", "The bot does not trade this pair.", "Бот эту пару не торгует.")}</p>}
      </div>
      {last && <ul className="-mx-4 m-0 mt-3 list-none border-t border-line p-0"><DecisionRow key={last.id} d={last} /></ul>}
    </div>
  );
}

const TF_NAMES: Tf[] = ["1m", "5m", "15m", "1h", "4h", "1d"];
function Market({ view, row }: { view: View; row: Row }) {
  const { t, lang, backend, radar, setRadar, setPick } = useStore();
  const [tf, setTf] = useState<Tf>("15m");
  const [tools, setTools] = useState<Tools>({ ema: true, vwap: true, rsi: false, macd: false, ai: true, smc: false });
  const bars = backend!.candles(row.mint, tf);
  const position = view.state.positions.find((p) => p.mint === row.mint) ?? null;
  const { closed: every } = view.state;
  const closed = useMemo(() => every.filter((c) => c.mint === row.mint), [every, row.mint]);
  const last = view.state.decisions.find((d) => d.mint === row.mint && d.action === "buy");
  const idea = last && view.now - last.t < 4 * 3_600_000 && !closed.some((c) => c.openedAt >= last.t) ? last : null;
  const chip = (on: boolean) => cx("min-h-9 rounded-md px-2.5 text-[15px] font-semibold", on ? "bg-raised text-ink" : "text-mute hover:text-ink");
  return (
    <section className="@container flex min-h-0 min-w-0 flex-1 flex-col" aria-label={t("Графік", "Chart", "График")}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:gap-x-5">
        <h1 className="m-0 text-xl">{row.sym}<span className="hidden text-mute sm:inline">/USDC</span></h1>
        <span className="num text-2xl leading-none font-bold">{price(lang, row.price)}</span>
        <span className={cx("num text-lg font-semibold", tone(row.ch24h))}>{signedPct(lang, row.ch24h)}</span>
        <span className="num hidden text-[15px] text-soft @min-[620px]:inline">{t("Об'єм", "Volume", "Объём")} {compact(lang, row.vol24h)}</span>
        <span className="num hidden text-[15px] text-soft @min-[780px]:inline">{t("Ліквідність", "Liquidity", "Ликвидность")} {compact(lang, row.liq)}</span>
        {stale(row, view.now) && <span className="font-semibold text-warn">{t(`Ціна застаріла, ${time(lang, row.at)}. Бот за нею не торгує.`, `Stale price from ${time(lang, row.at)}. The bot will not trade on it.`, `Цена устарела, ${time(lang, row.at)}. Бот по ней не торгует.`)}</span>}
        <button type="button" aria-pressed={radar} onClick={() => setRadar(!radar)} className={cx("ml-auto flex min-h-10 items-center gap-2 rounded-md px-3 font-semibold", radar ? "bg-peach text-bg" : "bg-raised hover:bg-line")}><Radar size={18} aria-hidden />{t("Радар", "Radar", "Радар")}</button>
      </header>
      {radar ? (
        <>
          <p className="m-0 px-4 pb-1 text-[15px] text-soft">{t("Ближче до центру сильніший сигнал, більша точка має більший об'єм. Обведені сильні для входу.", "Closer to the centre is a stronger signal; a larger dot has more volume. Ringed dots are strong enough to buy.", "Ближе к центру сильнее сигнал, у крупной точки больше объём. Обведены достаточно сильные для входа.")}</p>
          <Core radar onPick={(m) => (setPick(m), setRadar(false))} className="min-h-0 flex-1" />
        </>
      ) : (
        <>
          <div className="no-bar flex items-center gap-1 overflow-x-auto border-b border-line px-3 pb-1.5">
            {TF_NAMES.map((x) => { const off = !backend!.tfs.includes(x); return <button key={x} type="button" disabled={off} title={off ? t("Є лише в режимі наживо", "Live mode only", "Есть только в живом режиме") : undefined} aria-pressed={x === tf} onClick={() => setTf(x)} className={cx(chip(x === tf), "disabled:cursor-not-allowed disabled:opacity-40")}>{x === "1d" ? "1D" : x}</button>; })}
            <span className="mx-1 h-5 w-px shrink-0 bg-line" />
            {([["ema", "EMA"], ["vwap", "VWAP"], ["rsi", "RSI"], ["macd", "MACD"], ["ai", t("Рівні", "Levels", "Уровни")], ["smc", "SMC"]] as [keyof Tools, string][]).map(([k, name]) => <button key={k} type="button" aria-pressed={tools[k]} onClick={() => setTools({ ...tools, [k]: !tools[k] })} className={cx(chip(tools[k]), "shrink-0", k === "ai" && tools.ai && "text-peach")}>{name}</button>)}
          </div>
          <div className="relative min-h-0 flex-1">
            {!bars ? <Skeleton className="absolute inset-4" /> : bars.length < 2 ? <Empty>{t("Для цієї пари ще немає свічок.", "No candles for this pair yet.", "Для этой пары ещё нет свечей.")}</Empty> : <Chart id={row.mint} bars={bars} tf={tf} tools={tools} position={position} closed={closed} idea={idea} />}
          </div>
          <p className="m-0 px-4 py-1 text-[13px] text-mute">{t("Свічки:", "Candles:", "Свечи:")} <a className="text-soft" href="https://www.geckoterminal.com/solana/pools" target="_blank" rel="noreferrer">GeckoTerminal</a>. {t("Ціни:", "Prices:", "Цены:")} <a className="text-soft" href="https://jup.ag" target="_blank" rel="noreferrer">Jupiter</a>.{backend instanceof ReplayBackend && ` ${t("1m і 5m є в режимі наживо.", "1m and 5m are in live mode.", "1m и 5m есть в живом режиме.")}`}</p>
        </>
      )}
    </section>
  );
}

type DockTab = "positions" | "deals" | "pnl" | "journal";
function Dock({ view, className }: { view: View; className?: string }) {
  const { t } = useStore();
  const [tab, setTab] = useState<DockTab>("positions");
  const { state } = view;
  return (
    <section className={cx("flex min-h-0 flex-col", className)} aria-label={t("Угоди бота", "Bot trades", "Сделки бота")}>
      <Tabs className="shrink-0 border-b border-line px-2" label={t("Угоди бота", "Bot trades", "Сделки бота")} value={tab} onChange={setTab} items={[["positions", `${t("Позиції", "Positions", "Позиции")} ${state.positions.length}`], ["deals", `${t("Історія", "History", "История")} ${state.closed.length}`], ["pnl", "PnL"], ["journal", t("Журнал рішень", "Decision log", "Журнал решений")]]} />
      <div className="thin-bar min-h-0 flex-1 overflow-y-auto">
        {tab === "positions" && <Positions view={view} />}
        {tab === "deals" && <Deals closed={state.closed} />}
        {tab === "journal" && <Journal decisions={state.decisions.slice(0, 60)} />}
        {tab === "pnl" && <div className="grid gap-4 p-4 lg:grid-cols-[auto_minmax(0,1fr)]"><Stats view={view} /><Equity view={view} height={150} /></div>}
      </div>
    </section>
  );
}

export function Equity({ view, height }: { view: View; height: number }) {
  const { t } = useStore();
  /* The last point is the value right now, so the curve moves with the prices. */
  const now = view.state.vault ? summary(view.state, viewMarket(view)) : null;
  const points = [...view.state.equity.filter((p) => p.t < view.now), ...(now ? [{ t: view.now, value: now.value, net: now.net }] : [])];
  return <TimeChart title={t("Вартість сейфа", "Vault value", "Стоимость сейфа")} height={height} times={points.map((p) => p.t)} lines={[{ name: t("Сейф", "Vault", "Сейф"), color: "#d97f4e", values: points.map((p) => p.value) }, { name: t("Внесено", "Deposited", "Внесено"), color: "#988b9f", dash: true, values: points.map((p) => p.net) }]} />;
}

export function Terminal() {
  const { t, view, pick, tab, radar } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const panels = usePanels(box);
  const [side, setSide] = useState<"depth" | "book" | "tape">("depth");
  const row = view!.rows.find((r) => r.mint === pick) ?? view!.rows[0];
  const on = (x: PhoneTab) => (tab === x ? "flex" : "hidden");
  /* A folded panel leaves the page for the keyboard and screen readers too. */
  const folded = (size: number) => !size && "wide:invisible";
  return (
    <div ref={box} style={panels.style} className="flex h-[calc(100dvh-var(--top)-64px-env(safe-area-inset-bottom))] min-h-0 flex-col wide:grid wide:h-[calc(100dvh-var(--top))] wide:grid-cols-[var(--left)_auto_minmax(0,1fr)_auto_var(--right)] wide:grid-rows-[minmax(0,1fr)]">
      {!row ? <div className="p-6 wide:col-span-5"><Skeleton className="h-96" /><p className="text-soft">{t("Завантажую 200 пар…", "Loading 200 pairs…", "Загружаю 200 пар…")}</p></div> : (
        <>
          <Pairs view={view!} className={cx(on("pairs"), "min-w-0 flex-1 overflow-hidden wide:flex", folded(panels.sizes.left))} />
          <Divider panels={panels} panel="left" label={t("Ширина списку пар", "Width of the pair list", "Ширина списка пар")} />
          <div className={cx("min-h-0 min-w-0 flex-1 flex-col wide:flex", tab === "chart" || tab === "trades" ? "flex" : "hidden")}>
            <AccountBar view={view!} />
            <div className={cx("min-h-0 flex-1 flex-col wide:flex", on("chart"))}><Market view={view!} row={row} /></div>
            <Divider panels={panels} panel="dock" label={t("Висота панелі угод", "Height of the trades panel", "Высота панели сделок")} />
            <Dock view={view!} className={cx("wide:flex wide:h-[var(--dock)] wide:flex-none wide:overflow-hidden", on("trades"), "flex-1", folded(panels.sizes.dock))} />
          </div>
          <Divider panels={panels} panel="right" label={t("Ширина панелі бота", "Width of the bot panel", "Ширина панели бота")} />
          <aside aria-label={t("Панель бота", "Bot panel", "Панель бота")} className={cx("thin-bar min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden wide:flex", on("ai"), folded(panels.sizes.right))}>
            {!radar && <Core className="h-[270px] shrink-0 wide:h-[var(--core)]" />}
            {!radar && <Divider panels={panels} panel="core" label={t("Висота ядра", "Height of the core", "Высота ядра")} className="mb-3" />}
            <Mind view={view!} row={row} />
            <Tabs className="shrink-0 border-y border-line px-2" label={t("Глибина та угоди", "Depth and trades", "Глубина и сделки")} value={side === "book" && view!.mode !== "live" ? "depth" : side} onChange={setSide} items={[["depth", t("Глибина", "Depth", "Глубина")], ...(view!.mode === "live" ? [["book", t("Ордербук", "Order book", "Ордербук")] as ["book", string]] : []), ["tape", t("Стрічка", "Tape", "Лента")]]} />
            <div className="shrink-0">{side === "tape" ? <Tape row={row} /> : side === "book" && view!.mode === "live" ? <BookView mint={row.mint} now={row.price} /> : <DepthView row={row} />}</div>
          </aside>
        </>
      )}
    </div>
  );
}
