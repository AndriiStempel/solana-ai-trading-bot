"use client";

import type { View } from "@/lib/client/backend";
import { num, price, signedPct, signedUsd, time, usd } from "@/lib/format";
import { summary } from "@/lib/terminal/overview";
import type { ScanLine } from "@/lib/terminal/scan";
import { exitText, failText } from "@/lib/terminal/text";
import { useStore } from "./providers";
import { viewMarket } from "./tx-dialogs";
import { cx, Num, tone } from "./ui";

/** The account in one line. Every number comes from the same positions and closed trades as the lists below. */
export function AccountBar({ view, className }: { view: View; className?: string }) {
  const { t, lang } = useStore();
  if (!view.state.vault) return null;
  const a = summary(view.state, viewMarket(view));
  const money = (n: number) => signedUsd(lang, n);
  const item = (label: string, value: React.ReactNode, id?: string) => <div className="flex shrink-0 items-baseline gap-1.5" data-testid={id}><dt className="text-sm text-mute">{label}</dt><dd className="num m-0 font-semibold">{value}</dd></div>;
  return (
    <dl aria-label={t("Рахунок", "Account", "Счёт")} className={cx("no-bar m-0 flex min-h-11 shrink-0 items-center gap-x-5 overflow-x-auto whitespace-nowrap border-b border-line px-4", className)}>
      {item(t("Капітал", "Equity", "Капитал"), <Num value={a.value} format={(n) => usd(lang, n)} />, "equity")}
      {item(t("Загальний PnL", "Total PnL", "Общий PnL"), <span className={tone(a.total)}>{money(a.total)} <span className="font-normal">{signedPct(lang, a.share)}</span></span>, "total-pnl")}
      {item(t("Закриті", "Realized", "Закрытые"), <span className={tone(a.realized)}>{money(a.realized)}</span>, "realized")}
      {item(t("Відкриті", "Unrealized", "Открытые"), <span className={tone(a.open)}>{money(a.open)}</span>, "unrealized")}
      {Math.abs(a.other) >= 0.01 && item(t("SOL і виводи", "SOL and transfers", "SOL и выводы"), <span className={tone(a.other)}>{money(a.other)}</span>)}
      {item("Win rate", a.winRate === null ? "–" : <>{num(lang, a.winRate * 100, 1)}% <span className="font-normal text-soft">{a.won}/{a.closed}</span></>, "win-rate")}
    </dl>
  );
}

function Line({ x }: { x: ScanLine }) {
  const { t, lang } = useStore();
  const n = (v: number, d = 1) => num(lang, v, d);
  const text = ((): string => {
    switch (x.step) {
      case "price": return x.ok ? t(`Перевіряю ціну… $${price(lang, x.value)}`, `Checking price… $${price(lang, x.value)}`, `Проверяю цену… $${price(lang, x.value)}`) : t("Ціна застаріла, пропускаю", "Price is stale, skipping", "Цена устарела, пропускаю");
      case "volume": return `${t("Аналізую об'єм…", "Analyzing volume…", "Анализирую объём…")} ×${n(x.value, 2)} ${x.ok ? t("від звичного", "of usual", "от обычного") : t("від звичного, замало", "of usual, too low", "от обычного, мало")}`;
      case "trend": return `${t("Перевіряю тренд…", "Checking trend…", "Проверяю тренд…")} ${t("оцінка", "score", "оценка")} ${n(x.value, 0)}${x.ok ? "" : `, ${t("заслабкий", "too weak", "слишком слабый")}`}`;
      case "momentum": return `${t("Перевіряю імпульс…", "Checking momentum…", "Проверяю импульс…")} RSI ${n(x.value, 0)}${x.ok ? "" : `, ${x.why === "hot" ? t("перегрів", "overheated", "перегрев") : t("імпульс згасає", "momentum is fading", "импульс угасает")}`}`;
      case "cost": return `${x.ok ? t("Сигнал підтверджено.", "Signal confirmed.", "Сигнал подтверждён.") : t("Сигнал є, але вхід задорогий.", "Signal found, but entry costs too much.", "Сигнал есть, но вход слишком дорогой.")} ${t("Вплив на ціну", "Price impact", "Влияние на цену")} ${n(x.value * 100, 2)}%`;
      case "held": return `${t("Позицію відкрито, стежу за TP і SL.", "Position open, watching TP and SL.", "Позиция открыта, слежу за TP и SL.")} ${signedPct(lang, x.value)}`;
      case "opened": return `${t("Купівля на", "Bought for", "Покупка на")} ${usd(lang, x.value, 0)}`;
      case "blocked": return `${t("Відхилено ризик-модулем:", "Rejected by risk checks:", "Отклонено риск-модулем:")} ${x.why.map((c) => failText(t, c)).join(", ")}`;
      case "closed": return `${t("Закрито:", "Closed:", "Закрыто:")} ${exitText(t, x.reason)}, ${signedUsd(lang, x.value)}`;
    }
  })();
  const loud = x.step === "opened" ? "text-peach" : x.step === "closed" ? (x.ok ? "text-gain" : "text-loss") : x.step === "cost" && x.ok ? "text-gain" : x.step === "blocked" || (x.step === "cost" && !x.ok) ? "text-warn" : x.ok ? "text-soft" : "text-mute";
  return <li className="grid grid-cols-[58px_62px_minmax(0,1fr)] gap-2 py-[3px]"><span className="text-mute">{time(lang, x.t, true)}</span><b className="truncate">{x.sym}</b><span className={cx("min-w-0 break-words", loud)}>{text}</span></li>;
}

/** The scanner at work: the newest checks on top. */
export function ScanLog({ view }: { view: View }) {
  const { t } = useStore();
  const { scan, state } = view;
  if (!scan) return null;
  const idle = !state.vault || !state.running ? t("Сканер зупинено.", "The scanner is stopped.", "Сканер остановлен.") : view.problem ? t("Немає поточних цін, сканер чекає.", "No current prices, so the scanner is waiting.", "Нет текущих цен, сканер ждёт.") : view.now < state.pausedUntil ? t("Пауза за правилами ризику.", "Paused by the risk rules.", "Пауза по правилам риска.") : scan.length ? null : t("Завантажую свічки для перших монет…", "Loading candles for the first coins…", "Загружаю свечи для первых монет…");
  return (
    <section aria-label={t("Журнал сканера", "Scanner log", "Журнал сканера")} className="mt-3 rounded-lg border border-line bg-bg">
      <header className="flex items-center gap-2 border-b border-line px-3 py-1.5"><span aria-hidden className={cx("size-2 rounded-full", idle ? "bg-mute" : "animate-pulse bg-gain")} /><h3 className="m-0 text-[15px]">{t("Сканер", "Scanner", "Сканер")}</h3></header>
      {idle && <p className="m-0 px-3 py-2 text-[15px] text-warn">{idle}</p>}
      <ul data-testid="scan" className="num thin-bar m-0 h-52 list-none overflow-y-auto px-3 py-1.5 text-[14px] leading-snug">{scan.map((x) => <Line key={x.id} x={x} />)}</ul>
    </section>
  );
}
