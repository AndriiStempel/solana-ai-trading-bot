"use client";

import { useEffect, useState, type ReactNode } from "react";
import { monthYear, signedPct, usd, utcDay } from "@/lib/format";
import { type Experiment } from "@/lib/terminal/experiment";
import { BalanceChart, Trades, type WindowPair, type WindowRun } from "./backtest-window";
import { useStore } from "./providers";
import { cx, Skeleton, tone } from "./ui";

/** Розділ сторінки «Перевірка» під прикладом: власний заголовок і лінія, щоб справжні числа не змішувалися з вигаданими. */
const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section id="history" className="mx-auto max-w-[1180px] border-t border-line px-4 pb-28 pt-10 sm:px-6 md:pb-14">
    <h2 className="m-0 mb-6 text-[clamp(24px,3vw,34px)]">{title}</h2>
    {children}
  </section>
);

/** Результати стратегії «Відскок» на справжніх минулих цінах, прибуткові й збиткові. */
export function Results() {
  const { t, lang, framed } = useStore();
  const [x, setX] = useState<Experiment | null>(null);
  const [w, setW] = useState<WindowPair | null>(null);
  const [mode, setMode] = useState<"long" | "both">("both");
  const [failed, setFailed] = useState(false);
  const title = t("Перевірка на минулих цінах", "Backtest on past prices", "Проверка на прошлых ценах");

  // experiment.json — підсумок за всю історію; window-shorts.json — реальні угоди + крива за вікно (лонги / лонги+шорти)
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: Experiment) => on && (v.days?.length && v.long ? setX(v) : setFailed(true)))
      .catch(() => on && setFailed(true));
    fetch(framed ? "window-shorts.json" : "/window-shorts.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: WindowPair) => on && v.longsOnly?.curve?.length && setW(v))
      .catch(() => {});
    return () => void (on = false);
  }, [framed]);

  if (failed) {
    return (
      <Block title={title}>
        <p>{t("Результати не завантажилися. Оновіть сторінку.", "The results did not load. Refresh the page.", "Результаты не загрузились. Обновите страницу.")}</p>
      </Block>
    );
  }

  if (!x) {
    return (
      <Block title={title}>
        <Skeleton className="h-80" />
      </Block>
    );
  }

  const long = x.long.rebound;
  // Активний прогін за вікно: лише лонги або лонги+шорти (реальні дані з бектесту, нічого не вигадано)
  const active: WindowRun | null = w ? (mode === "both" ? w.combined : w.longsOnly) : null;
  const sum = active && {
    bars: active.days.map((d) => ({ t: d.t, share: d.pnl / (d.value - d.pnl || 1) })),
    startBal: active.start,
    endBal: active.end,
    winRet: active.ret,
    upDays: active.days.filter((d) => d.pnl > 0).length,
    downDays: active.days.filter((d) => d.pnl < 0).length,
    best: Math.max(...active.days.map((d) => d.pnl / (d.value - d.pnl || 1))),
    worst: Math.min(...active.days.map((d) => d.pnl / (d.value - d.pnl || 1))),
    totalTrades: active.longs + active.shorts,
  };

  return (
    <Block title={title}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">
        {t(
          `Перевірено стиль «Відскок»: він купує ліквідну монету після різкого падіння і продає за добу. Якщо з'являється новий сигнал, а місця немає, він закриває найгіршу позицію. Стиль «Сканер», з яким стартує новий рахунок, на минулих роках не перевірявся.`,
          "This is the rebound style: it buys a liquid coin after a sharp fall and sells a day later. When a new signal finds no room, it closes the weakest position. The scanner style, which a new account starts with, has not been tested on past years.",
          `Проверен стиль «Отскок»: он покупает ликвидную монету после резкого падения и продаёт через сутки. Если появляется новый сигнал, а места нет, он закрывает самую слабую позицию. Стиль «Сканер», с которым стартует новый счёт, на прошлых годах не проверялся.`
        )}
      </p>

      {/* Перемикач: лише лонги / лонги + шорти */}
      {w && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-line p-0.5">
            {([["long", t("Лише лонги", "Longs only", "Только лонги")], ["both", t("Лонги + шорти", "Longs + shorts", "Лонги + шорты")]] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setMode(k)} className={cx("rounded-md px-3 py-1.5 text-[13px] font-semibold", mode === k ? "bg-violet-strong text-white" : "text-soft")}>{label}</button>
            ))}
          </div>
          <span className="text-[12.5px] text-mute">
            {t("Лише лонги", "Longs only", "Только лонги")} <b className={tone(w.longsOnly.ret)}>{signedPct(lang, w.longsOnly.ret)}</b> · {t("з шортами", "with shorts", "с шортами")} <b className={tone(w.combined.ret)}>{signedPct(lang, w.combined.ret)}</b>
          </span>
        </div>
      )}

      {mode === "both" && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border px-4 py-2.5 text-[13px]" style={{ borderColor: "var(--amber, #ffcf6a)", color: "var(--amber, #ffcf6a)", background: "rgba(255,207,106,.1)" }}>
          ⚠ {t(
            "Шорти додано 30 грудня 2026 — дзеркало правила «Відскок»: шорт після такого ж різкого зростання, той самий час, стоп і ризик, плюс плата за позику 0,02%/год. Ці дні вже були використані як тестові, тож це не свіжа перевірка, а демонстрація. Результат показано як є, правило не підлаштовували.",
            "Shorts were added on 30 Dec 2026 — the mirror of the rebound rule: short after an equally sharp rise, same hold, stop and risk, plus a 0.02%/hour borrow cost. These days were already used as a test window, so this is a demonstration, not a fresh check. The result is shown as is; the rule was not tuned.",
            "Шорты добавлены 30 декабря 2026 — зеркало правила «Отскок»: шорт после такого же резкого роста, то же время, стоп и риск, плюс плата за заём 0,02%/час. Эти дни уже использованы как тестовое окно, поэтому это демонстрация, а не свежая проверка. Результат показан как есть, правило не подстраивали."
          )}
        </div>
      )}

      {/* Графік і щоденна динаміка */}
      <section className="rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Щоденна динаміка", "Daily Performance", "Ежедневная динамика")}
          </h3>
          {active && <span className="num text-xs text-soft">{utcDay(lang, active.from)} – {utcDay(lang, active.to)} · {t("вікно", "window", "окно")} {active.days.length} {t("дн.", "days", "дн.")}</span>}
        </div>

        {active && sum ? (
          <>
            <dl className="mb-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-soft">{t("Початок → кінець", "Start → end", "Начало → конец")}</dt>
                <dd className="num m-0 text-[15px] font-bold text-ink">{usd(lang, sum.startBal)} → {usd(lang, sum.endBal)}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-soft">{t("За вікно", "Over the window", "За окно")}</dt>
                <dd className={cx("num m-0 text-[15px] font-bold", tone(sum.winRet))}>{signedPct(lang, sum.winRet)}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-soft">{mode === "both" ? t("Лонги / шорти", "Longs / shorts", "Лонги / шорты") : t("Дні +/−", "Up / down days", "Дни +/−")}</dt>
                <dd className="num m-0 text-[15px] font-bold text-ink">{mode === "both" ? <><span className="text-violet">{active.longs}</span> / <span className="text-loss">{active.shorts}</span> {t("шорт", "short", "шорт")}</> : <><span className="text-gain">{sum.upDays}</span> / <span className="text-loss">{sum.downDays}</span> · {sum.totalTrades} {t("угод", "trades", "сделок")}</>}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-soft">{t("Найкращий / найгірший", "Best / worst", "Лучший / худший")}</dt>
                <dd className="num m-0 text-[15px] font-bold"><span className="text-gain">{signedPct(lang, sum.best)}</span> <span className="text-soft">/</span> <span className="text-loss">{signedPct(lang, sum.worst)}</span></dd>
              </div>
            </dl>

            <BalanceChart data={active} />

            <h4 className="mb-2 mt-6 text-[11px] font-bold uppercase tracking-wide text-soft">{t("За днями", "By day", "По дням")}</h4>
            <Days days={sum.bars} label={t("Прибуток/збиток за день", "Profit/Loss per day", "Прибыль/убыток за день")} />

            <p className="mb-0 mt-4 max-w-[76ch] text-[13px] text-soft">
              {t(
                "Фіолетова лінія — баланс бота, пунктир — якби просто купити й тримати SOL. Деякі дні в плюсі чи мінусі через позиції, що ще відкриті, тому прибуток дня може бути без закритих угод того дня — це видно у списку угод нижче за часом відкриття й закриття. Це коротке недавнє вікно; повний результат за всю історію — у блоці «Повна історія», і він від'ємний.",
                "The violet line is the bot’s balance; the dashed line is simply buying and holding SOL. Some days are up or down because of positions still open, so a day’s gain can show with no trades closed that day — see the trade list below with each trade’s open and close time. This is a short recent window; the full-history result is in “Full history” below and it is negative.",
                "Фиолетовая линия — баланс бота, пунктир — если просто купить и держать SOL. Некоторые дни в плюсе или минусе из-за ещё открытых позиций, поэтому прибыль дня может быть без закрытых сделок в тот день — это видно в списке сделок ниже по времени открытия и закрытия. Это короткое недавнее окно; полный результат за всю историю — в блоке «Полная история», и он отрицательный."
              )}
            </p>
          </>
        ) : <Skeleton className="h-80" />}
      </section>

      {/* Реальний список угод */}
      <section className="mt-6 rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Угоди", "Trades", "Сделки")}
          </h3>
          {active && <span className="num text-xs text-soft">{active.trades.length} {t("угод", "trades", "сделок")}</span>}
        </div>
        {active ? <Trades trades={active.trades} /> : <Skeleton className="h-40" />}
      </section>

      {/* Повна історія — лише лонги */}
      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-panel p-4 sm:p-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Повна історія", "Full history", "Полная история")}
          </h3>
          <p className="mb-3 mt-1 text-[12px] text-mute">{monthYear(lang, long.from)} – {monthYear(lang, long.to)}, {t("лише лонги", "longs only", "только лонги")}. {t("Тримати SOL:", "Holding SOL:", "Держать SOL:")} {signedPct(lang, long.hold)}</p>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-soft">{t("Загальна прибутковість", "Total Return", "Общая доходность")}</span>
              <span className={cx("num font-bold", tone(long.ret))}>{signedPct(lang, long.ret)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Частка виграшів", "Win Rate", "Доля выигрышей")}</span>
              <span className="num text-ink">{(long.wins / long.trades * 100).toFixed(1)}% <span className="text-mute">({long.wins}/{long.trades})</span></span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Середній виграш", "Avg Win", "Ср. выигрыш")}</span>
              <span className="num text-gain">{signedPct(lang, long.avgWin)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Середній збиток", "Avg Loss", "Ср. убыток")}</span>
              <span className="num text-loss">{signedPct(lang, long.avgLoss)}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-panel p-4 sm:p-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Ризик", "Risk", "Риск")}
          </h3>
          <p className="mb-3 mt-1 text-[12px] text-mute">{t("За всю історію", "Over the full history", "За всю историю")}</p>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-soft">{t("Найбільша просадка", "Max Drawdown", "Макс. просадка")}</span>
              <span className="num font-bold text-loss">{signedPct(lang, -long.drawdown)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Коефіцієнт Шарпа", "Sharpe", "Коэффициент Шарпа")}</span>
              <span className={cx("num", tone(long.quality.sharpe))}>{long.quality.sharpe.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Усього угод", "Trades", "Всего сделок")}</span>
              <span className="num text-ink">{long.trades}</span>
            </div>
          </div>
        </div>
      </section>
    </Block>
  );
}

/**
 * Внутрішній компонент для відображення стовпчиків прибутку/збитку.
 * Повторює логіку компонента Days з основного коду.
 */
function Days({ days, label }: { days: { t: number; share: number; money?: number }[]; label: string }) {
  const { lang } = useStore();
  // Обчислення масштабу для графіку
  const up = Math.max(...days.map((d) => d.share), 0);
  const down = Math.max(...days.map((d) => -d.share), 0);
  const all = up + down || 1;
  const part = (n: number) => `${(Math.abs(n) / all) * 100}%`;

  return (
    <ul aria-label={label} className="m-0 flex list-none gap-1 p-0 sm:gap-2">
      {days.map((d) => (
        <li key={d.t} className="min-w-0 max-w-36 flex-1 text-center">
          <div className="relative h-[120px] rounded-md bg-raised/40 sm:h-[150px]">
            {/* Лінія нуля */}
            <span className="absolute inset-x-0 h-px bg-mute" style={{ top: part(up) }} />
            
            {/* Стовпчик */}
            {d.share !== 0 && (
              <span
                className={cx(
                  "absolute inset-x-[18%]",
                  d.share > 0 ? "rounded-t-[4px] bg-gain" : "rounded-b-[4px] bg-loss"
                )}
                style={{
                  height: `max(2px, ${part(d.share)})`,
                  ...(d.share > 0 ? { bottom: part(down) } : { top: part(up) }),
                }}
              />
            )}
          </div>
          
          {/* Відсоток */}
          <b className={cx("num mt-1.5 block text-[13px] leading-tight sm:text-base", tone(d.share))}>
            {signedPct(lang, d.share).replace("%", "")}
          </b>
          
          {/* Гроші (опціонально) */}
          {d.money !== undefined && (
            <span className="num block text-[12px] text-ink sm:text-[15px]">
              {usd(lang, d.money)}
            </span>
          )}
          
          {/* Дата */}
          <span className="num block text-[12px] text-soft sm:text-[13px]">
            {utcDay(lang, d.t)}
          </span>
        </li>
      ))}
    </ul>
  );
}
