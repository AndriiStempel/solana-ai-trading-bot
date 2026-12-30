"use client";

import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { View } from "@/lib/client/backend";
import { dateTime, num, price, signedPct, signedUsd, time, usd } from "@/lib/format";
import type { Closed, Decision, Position } from "@/lib/terminal/engine";
import { summary } from "@/lib/terminal/overview";
import { split, verdict } from "@/lib/terminal/review";
import { checkText, exitText, failText, outcomeText, verdictText, whyNotText, whyText } from "@/lib/terminal/text";
import { useStore } from "./providers";
import { viewMarket } from "./tx-dialogs";
import { cx, Empty, tone } from "./ui";

const Cell = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <div className={cx("min-w-0", className)}><div className="text-sm text-mute">{label}</div><div className="num truncate font-semibold">{children}</div></div>
);

/** Distance between stop and target with the price between them, so risk is visible at a glance. */
function Rail({ p, now }: { p: Position; now: number }) {
  const k = (v: number) => `${Math.max(0, Math.min(100, ((v - p.stop) / (p.take - p.stop)) * 100))}%`;
  const { lang } = useStore();
  return (
    <div className="num">
      <div className="relative mt-1 h-2 rounded-full bg-raised">
        <span className={cx("absolute inset-y-0 rounded-full", now >= p.entry ? "bg-gain" : "bg-loss")} style={{ left: now >= p.entry ? k(p.entry) : k(now), right: `calc(100% - ${now >= p.entry ? k(now) : k(p.entry)})` }} />
        <span className="absolute -inset-y-1 w-0.5 bg-peach" style={{ left: k(p.entry) }} />
        <span className="absolute -inset-y-1 w-1 rounded bg-ink" style={{ left: k(now) }} />
      </div>
      <div className="mt-1 flex justify-between text-sm"><span className="text-loss">{price(lang, p.stop)}</span><span className="text-gain">{price(lang, p.take)}</span></div>
    </div>
  );
}

export function Positions({ view }: { view: View }) {
  const { t, lang, act, setPick, setTab, setRadar } = useStore();
  const rows = new Map(view.rows.map((r) => [r.mint, r]));
  if (!view.state.positions.length) return <Empty>{!view.state.vault || !view.state.running ? t("Відкритих позицій немає.", "No open positions.", "Открытых позиций нет.") : view.state.limits.style === "scan" ? t("Відкритих позицій немає. Сканер шукає сигнал.", "No open positions. The scanner is looking for a signal.", "Открытых позиций нет. Сканер ищет сигнал.") : view.state.limits.style === "rebound" ? t("Відкритих позицій немає. Бот чекає, поки ліквідна монета різко впаде. Таке буває не щодня.", "No open positions. The bot is waiting for a sharp fall of a liquid coin. That does not happen every day.", "Открытых позиций нет. Бот ждёт, пока ликвидная монета резко упадёт. Такое бывает не каждый день.") : t("Відкритих позицій немає. Бот чекає на сильний сигнал.", "No open positions. The bot is waiting for a strong signal.", "Открытых позиций нет. Бот ждёт сильного сигнала.")}</Empty>;
  return (
    <ul className="@container m-0 list-none divide-y divide-line p-0">
      {view.state.positions.map((p) => {
        const now = rows.get(p.mint)?.price ?? p.entry;
        const pnl = p.units * now - p.cost;
        return (
          <li key={p.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 @min-[640px]:grid-cols-[0.8fr_1.2fr_1.1fr_minmax(110px,1.2fr)_auto]">
            <button type="button" onClick={() => (setPick(p.mint), setTab("chart"), setRadar(false))} className="min-w-0 text-left"><b className="block truncate text-lg leading-tight">{p.sym}</b><span className="text-sm text-mute">{time(lang, p.openedAt)} · {p.by === "claude" ? "Claude" : t("правила", "rules", "правила")}</span></button>
            <Cell label={t("Вхід і ціна зараз", "Entry and price now", "Вход и цена сейчас")} className="hidden @min-[640px]:block">{price(lang, p.entry)} <span className="font-normal text-soft">{price(lang, now)}</span></Cell>
            <Cell label={`${t("Результат", "Result", "Результат")} · ${usd(lang, p.cost, 0)}`}><span className={tone(pnl)}>{signedUsd(lang, pnl)} <span className="font-normal">{signedPct(lang, pnl / p.cost)}</span></span></Cell>
            <div className="order-last col-span-3 @min-[640px]:order-none @min-[640px]:col-span-1"><Rail p={p} now={now} /></div>
            <button type="button" onClick={() => void act({ type: "close", id: p.id })} aria-label={t(`Закрити позицію ${p.sym}`, `Close ${p.sym} position`, `Закрыть позицию ${p.sym}`)} className="min-h-10 rounded-md bg-raised px-3 font-semibold hover:bg-line">{t("Закрити", "Close", "Закрыть")}</button>
          </li>
        );
      })}
    </ul>
  );
}

/** The price on screen when the trade was decided, under the price it really got. */
function Wanted({ at }: { at: number }) {
  const { t, lang } = useStore();
  return <span className="block text-sm text-mute">{t("на екрані", "on screen", "на экране")} {price(lang, at)}</span>;
}

export function Deals({ closed }: { closed: Closed[] }) {
  const { t, lang } = useStore();
  if (!closed.length) return <Empty>{t("Закритих угод ще немає.", "No closed trades yet.", "Закрытых сделок пока нет.")}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="num w-full min-w-[860px] border-collapse text-left">
        <thead className="text-sm text-mute"><tr>{[t("Пара", "Pair", "Пара"), t("Відкрито", "Opened", "Открыта"), t("Закрито", "Closed", "Закрыта"), t("Вхід", "Entry", "Вход"), t("Вихід", "Exit", "Выход"), t("Сума", "Size", "Сумма"), t("Чому", "Why", "Почему"), t("Витрати", "Costs", "Расходы"), t("Головна причина", "Main reason", "Главная причина"), t("Результат", "Result", "Результат")].map((h, i) => <th key={h} className={cx("px-4 py-2 font-medium", i === 9 && "text-right")}>{h}</th>)}</tr></thead>
        <tbody>
          {closed.map((c) => (
            <tr key={c.id + c.closedAt} className="border-t border-line"><td className="px-4 py-2 font-semibold">{c.sym}</td><td className="px-4 text-soft">{dateTime(lang, c.openedAt)}</td><td className="px-4 text-soft">{dateTime(lang, c.closedAt)}</td><td className="px-4">{price(lang, c.entry)}<Wanted at={c.quoted} /></td><td className="px-4">{price(lang, c.exit)}<Wanted at={c.exitQuoted} /></td><td className="px-4">{usd(lang, c.cost, 0)}</td><td className="px-4 text-soft">{exitText(t, c.reason)}</td><td className="px-4 text-soft">{signedUsd(lang, split(c).costs)}</td><td className="px-4 text-soft">{verdictText(t, verdict(c))}</td><td className={cx("px-4 text-right font-semibold", tone(c.pnl))}>{signedUsd(lang, c.pnl)}<span className="block text-sm font-normal">{signedPct(lang, c.pnl / c.cost)}</span></td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DecisionRow({ d, open: start = false }: { d: Decision; open?: boolean }) {
  const { t, lang } = useStore();
  const [open, setOpen] = useState(start);
  const failed = d.checks.filter((c) => !c.ok);
  return (
    <li className="px-4 py-2.5">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[52px_minmax(0,1fr)_auto] items-baseline gap-3 text-left">
        <span className="num text-sm text-mute">{time(lang, d.t)}</span>
        <span className="min-w-0"><b>{d.sym}</b> <span className="text-soft">{d.outcome === "blocked" ? failed.map((c) => failText(t, c.id)).join(", ") : whyText(t, d)}</span></span>
        <span className={cx("shrink-0 font-semibold", d.outcome === "opened" ? "text-peach" : d.outcome === "blocked" ? "text-warn" : "text-soft")}>{outcomeText(t, d.outcome)}</span>
      </button>
      {open && (
        <div className="mt-2 pl-0 sm:pl-16">
          {d.outcome === "blocked" && <p className="mt-0">{whyText(t, d)}</p>}
          <dl className="num m-0 flex flex-wrap gap-x-5 gap-y-1">
            {([[t("Вирішив", "Decided by", "Решил"), d.by === "claude" ? "Claude" : d.by === "grok" ? "Grok" : t("правила", "rules", "правила")], [t("Оцінка", "Score", "Оценка"), d.score], ["RSI", d.rsi], ...(d.action === "buy" ? [[t("Впевненість", "Confidence", "Уверенность"), `${Math.round(d.confidence * 100)}%`], [t("Вхід", "Entry", "Вход"), price(lang, d.entry)], [t("Стратегія", "Strategy", "Стратегия"), d.strategy === "scan" ? t("сканер", "scanner", "сканер") : d.strategy === "range" ? t("рух убік", "sideways", "боковик") : d.strategy === "rebound" ? t("відскок", "rebound", "отскок") : t("тренд", "trend", "тренд")], ["Stop-loss", price(lang, d.stop)], ["Take-profit", price(lang, d.take)], [t("Розмір", "Size", "Размер"), usd(lang, d.sizeUsd, 0)]] : [])] as [string, ReactNode][]).map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="text-mute">{k}</dt><dd className="m-0 font-semibold">{v}</dd></div>)}
          </dl>
          {d.action === "buy" && <p className="mb-0"><span className="text-warn">{t("Проти: ", "Against: ", "Против: ")}</span>{whyNotText(t, d)}{d.worstUsd > 0 && <span className="num"> {t("Якщо спрацює стоп, збиток до", "Risk on this trade, up to", "Риск на эту сделку, до")} <b className="text-loss">{usd(lang, d.worstUsd)}</b>.</span>}</p>}
          {d.invalidation && <p className="mb-0 text-soft">{t("Скасує ідею: ", "What cancels it: ", "Отменит идею: ")}{d.invalidation}</p>}
          {d.checks.length > 0 && <ul className="m-0 mt-2 grid list-none gap-x-6 p-0 text-[15px] sm:grid-cols-2">{d.checks.map((c) => <li key={c.id} className="flex items-center gap-2 text-soft">{c.ok ? <Check size={16} className="shrink-0 text-gain" aria-label={t("так", "yes", "да")} /> : <X size={16} className="shrink-0 text-loss" aria-label={t("ні", "no", "нет")} />}{checkText(t, c.id)}</li>)}</ul>}
        </div>
      )}
    </li>
  );
}

export function Journal({ decisions }: { decisions: Decision[] }) {
  const { t } = useStore();
  if (!decisions.length) return <Empty>{t("Журнал порожній: жоден аналіз ще не відбувся.", "The journal is empty: no analysis has run yet.", "Журнал пуст: анализа ещё не было.")}</Empty>;
  return <ul className="m-0 list-none divide-y divide-line p-0">{decisions.map((d) => <DecisionRow key={d.id} d={d} />)}</ul>;
}

export function Stats({ view }: { view: View }) {
  const { t, lang } = useStore();
  const a = summary(view.state, viewMarket(view));
  const items: [string, ReactNode][] = [
    [t("Загальний результат", "Total result", "Общий результат"), <span key="a" className={tone(a.total)}>{signedUsd(lang, a.total)}</span>],
    [t("Прибуткові угоди", "Winning trades", "Сделки в плюс"), <span key="b"><span className="text-gain">{signedUsd(lang, a.gain)}</span> <span className="text-soft">× {num(lang, a.won)}</span></span>],
    [t("Збиткові угоди", "Losing trades", "Сделки в минус"), <span key="c"><span className="text-loss">{signedUsd(lang, a.loss)}</span> <span className="text-soft">× {num(lang, a.lost)}</span></span>],
    [t("Відкриті позиції", "Open positions", "Открытые позиции"), <span key="d"><span className={tone(a.open)}>{signedUsd(lang, a.open)}</span> <span className="text-soft">× {num(lang, a.positions)}</span></span>],
    ...(Math.abs(a.other) >= 0.01 ? [[t("SOL і виводи", "SOL and transfers", "SOL и выводы"), <span key="e" className={tone(a.other)}>{signedUsd(lang, a.other)}</span>] as [string, ReactNode]] : []),
    ["Win rate", a.winRate === null ? "–" : `${num(lang, a.winRate * 100, 1)}%`],
  ];
  return <dl className="num m-0 flex flex-wrap gap-x-8 gap-y-2">{items.map(([k, v]) => <div key={k}><dt className="text-sm text-mute">{k}</dt><dd className="m-0 text-xl font-semibold">{v}</dd></div>)}</dl>;
}
