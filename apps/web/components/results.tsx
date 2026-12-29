"use client";

import { useEffect, useState } from "react";
import { signedPct, usd, utcDay } from "@/lib/format";
import { type Experiment } from "@/lib/terminal/experiment";
import { BalanceChart, Trades, type WindowData } from "./backtest-window";
import { useStore } from "./providers";
import { cx, Page, Skeleton, tone } from "./ui";

/**
 * Компонент відображення результатів бектесту.
 * Використовує ті ж UI-компоненти, що й основний інтерфейс (Days, Page, etc.)
 */
export function Results() {
  const { t, lang, framed } = useStore();
  const [x, setX] = useState<Experiment | null>(null);
  const [w, setW] = useState<WindowData | null>(null);
  const [failed, setFailed] = useState(false);

  // Завантаження experiment.json (підсумок за всю історію) і window.json (реальні угоди + крива за вікно)
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: Experiment) => on && (v.days?.length && v.long ? setX(v) : setFailed(true)))
      .catch(() => on && setFailed(true));
    fetch(framed ? "window.json" : "/window.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: WindowData) => on && v.curve?.length && setW(v))
      .catch(() => {});
    return () => void (on = false);
  }, [framed]);

  if (failed) {
    return (
      <Page title={t("Перевірка на історії", "Backtest", "Проверка на истории")}>
        <p>{t("Результати не завантажилися. Оновіть сторінку.", "The results did not load. Refresh the page.", "Результаты не загрузились. Обновите страницу.")}</p>
      </Page>
    );
  }

  if (!x) {
    return (
      <Page title={t("Перевірка на історії", "Backtest", "Проверка на истории")}>
        <Skeleton className="h-80" />
      </Page>
    );
  }

  // Трансформація даних з JSON у формат, зрозумілий компоненту Days
  // days[] з JSON має: t, pnl, value, hold, trades
  // Компонент Days очікує: t, share (у частках), money
  const test = x.days.map((d) => ({
    t: d.t,
    share: d.pnl / (d.value - d.pnl || 1), // % прибутку за день від балансу на початок дня
  }));

  // Додаткові метрики для аналізу
  const last = x.days[x.days.length - 1];
  const long = x.long.rebound;

  // Підсумок по вікну днів (реальні дані з бектесту, нічого не вигадано)
  const startBal = x.days[0].value - x.days[0].pnl;
  const endBal = last.value;
  const winRet = startBal ? endBal / startBal - 1 : 0;
  const upDays = x.days.filter((d) => d.pnl > 0).length;
  const downDays = x.days.filter((d) => d.pnl < 0).length;
  const shares = x.days.map((d) => d.pnl / (d.value - d.pnl || 1));
  const best = Math.max(...shares);
  const worst = Math.min(...shares);
  const totalTrades = x.days.reduce((a, d) => a + d.trades, 0);

  return (
    <Page title={t("Перевірка на минулих цінах", "Tested on past prices", "Проверка на прошлых ценах")}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">
        {t(
          `Бот торгує стилем «Відскок»: купує ліквідну монету після різкого падіння і продає за добу. Якщо з'являється новий сигнал, а місця немає, він закриває найгіршу позицію.`,
          "The bot trades the rebound style: it buys a liquid coin after a sharp fall and sells a day later. When a new signal finds no room, it closes the weakest position.",
          `Бот торгует стилем «Отскок»: покупает ликвидную монету после резкого падения и продаёт через сутки. Если появляется новый сигнал, а места нет, он закрывает самую слабую позицию.`
        )}
      </p>

      {/* Графік PnL по днях */}
      <section className="rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Щоденна динаміка", "Daily Performance", "Ежедневная динамика")}
          </h3>
          <span className="num text-xs text-soft">
            {utcDay(lang, x.days[0].t)} – {utcDay(lang, last.t)} · {t("вікно", "window", "окно")} {x.days.length} {t("дн.", "days", "дн.")}
          </span>
        </div>

        <dl className="mb-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-soft">{t("Початок → кінець", "Start → end", "Начало → конец")}</dt>
            <dd className="num m-0 text-[15px] font-bold text-ink">{usd(lang, startBal)} → {usd(lang, endBal)}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-soft">{t("За вікно", "Over the window", "За окно")}</dt>
            <dd className={cx("num m-0 text-[15px] font-bold", tone(winRet))}>{signedPct(lang, winRet)}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-soft">{t("Дні +/−", "Up / down days", "Дни +/−")}</dt>
            <dd className="num m-0 text-[15px] font-bold text-ink"><span className="text-gain">{upDays}</span> / <span className="text-loss">{downDays}</span> · {totalTrades} {t("угод", "trades", "сделок")}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-soft">{t("Найкращий / найгірший", "Best / worst", "Лучший / худший")}</dt>
            <dd className="num m-0 text-[15px] font-bold"><span className="text-gain">{signedPct(lang, best)}</span> <span className="text-soft">/</span> <span className="text-loss">{signedPct(lang, worst)}</span></dd>
          </div>
        </dl>

        {/* Реальна крива балансу в часі */}
        {w ? <BalanceChart data={w} /> : <Skeleton className="h-64" />}

        {/* Щоденні стовпці — менші, під графіком */}
        <h4 className="mb-2 mt-6 text-[11px] font-bold uppercase tracking-wide text-soft">{t("За днями", "By day", "По дням")}</h4>
        <Days days={test} label={t("Прибуток/збиток за день", "Profit/Loss per day", "Прибыль/убыток за день")} />

        <p className="mb-0 mt-4 max-w-[76ch] text-[13px] text-soft">
          {t(
            "Фіолетова лінія — баланс бота, пунктир — якби просто купити й тримати SOL. Деякі дні в плюсі чи мінусі через позиції, що ще відкриті: наприклад 23 грудня відкрито 4 угоди і жодної не закрито того дня, тому плюс того дня — з відкритих позицій, які закрилися наступного дня (видно у списку угод нижче). Це коротке недавнє вікно; повний результат за всю історію — у блоці «Повна історія», і він від'ємний. Короткий плюс тут не означає, що бот заробляє.",
            "The violet line is the bot’s balance; the dashed line is simply buying and holding SOL. Some days are up or down because of positions still open: e.g. on Dec 23 four trades were opened and none closed that day, so that day’s gain is from open positions that closed the next day (visible in the trade list below). This is a short recent window; the full-history result is in “Full history” below and it is negative. A short plus here does not mean the bot earns.",
            "Фиолетовая линия — баланс бота, пунктир — если просто купить и держать SOL. Некоторые дни в плюсе или минусе из-за ещё открытых позиций: например 23 декабря открыто 4 сделки и ни одна не закрыта в тот день, поэтому плюс того дня — из открытых позиций, закрывшихся на следующий день (видно в списке сделок ниже). Это короткое недавнее окно; полный результат за всю историю — в блоке «Полная история», и он отрицательный. Короткий плюс здесь не значит, что бот зарабатывает."
          )}
        </p>
      </section>

      {/* Реальний список угод */}
      <section className="mt-6 rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Угоди", "Trades", "Сделки")}
          </h3>
          {w && <span className="num text-xs text-soft">{w.trades.length} {t("угод", "trades", "сделок")}</span>}
        </div>
        {w ? <Trades trades={w.trades} /> : <Skeleton className="h-40" />}
      </section>

      {/* Повна історія — лише лонги */}
      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-panel p-4 sm:p-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">
            {t("Повна історія", "Full history", "Полная история")}
          </h3>
          <p className="mb-3 mt-1 text-[12px] text-mute">{t("Січень 2025 – листопад 2026, лише лонги", "Jan 2025 – Nov 2026, longs only", "Январь 2025 – ноябрь 2026, только лонги")}</p>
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
    </Page>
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
