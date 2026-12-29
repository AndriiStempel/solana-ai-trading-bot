"use client";

import { useEffect, useState } from "react";
import { signedPct, usd, utcDay, utcTime } from "@/lib/format";
import { type Experiment } from "@/lib/terminal/experiment";
import { Crossing } from "./crossing";
import { ForwardTest } from "./forward";
import { useStore } from "./providers";
import { cx, Page, Skeleton, tone } from "./ui";

/**
 * Компонент відображення результатів бектесту.
 * Використовує ті ж UI-компоненти, що й основний інтерфейс (Days, Page, etc.)
 */
export function Results() {
  const { t, lang, framed, view } = useStore();
  const [x, setX] = useState<Experiment | null>(null);
  const [failed, setFailed] = useState(false);

  // Завантаження experiment.json
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: Experiment) => on && (v.days?.length && v.long ? setX(v) : setFailed(true)))
      .catch(() => on && setFailed(true));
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
    share: d.pnl / (d.value - d.pnl || 1), // Розрахунок % прибутку від початкової вартості дня
    money: d.value / 100, // Умовне значення для візуалізації (або можна використовувати реальні суми)
  }));

  // Додаткові метрики для аналізу
  const last = x.days[x.days.length - 1];
  const held = x.days.reduce((a, d) => a + d.hold, 0) / 10_000;
  const long = x.long.rebound;
  
  // Якщо є live-дані, додаємо їх до відображення
  const own = view?.mode === "live" ? [] : []; // Тут можна підключити ownDays(view.state.equity) якщо потрібно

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
        <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-soft">
          {t("Щоденна динаміка", "Daily Performance", "Ежедневная динамика")}
        </h3>
        <Days days={test} label={t("Прибуток/збиток за день", "Profit/Loss per day", "Прибыль/убыток за день")} />
      </section>

      {/* Детальна таблиця */}
      <section className="mt-6 rounded-xl bg-panel p-4 sm:p-6">
        <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-soft">
          {t("Деталі транзакцій", "Transaction Details", "Детали транзакций")}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-mute/50 text-xs uppercase text-soft">
              <tr>
                <th className="pb-3 pr-4">{t("Дата", "Date", "Дата")}</th>
                <th className="pb-3 pr-4">{t("PnL", "PnL", "PnL")}</th>
                <th className="pb-3 pr-4">{t("Баланс", "Balance", "Баланс")}</th>
                <th className="pb-3">{t("Трафи", "Trades", "Сделки")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mute/30">
              {x.days.map((day, idx) => (
                <tr key={idx} className="group hover:bg-raised/30 transition-colors">
                  <td className="py-3 pr-4 font-mono text-xs text-ink">
                    {utcDay(lang, day.t)}
                  </td>
                  <td className={`py-3 pr-4 font-mono font-bold ${tone(day.pnl)}`}>
                    {signedPct(lang, day.pnl / (day.value - day.pnl))}
                  </td>
                  <td className="py-3 pr-4 font-mono text-ink">
                    {usd(lang, day.value)}
                  </td>
                  <td className="py-3 font-mono text-soft">{day.trades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Статистика довгих позицій */}
      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-panel p-4 sm:p-6">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wider text-soft">
            {t("Статистика довгих позицій", "Long Position Stats", "Статистика длинных позиций")}
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-soft">{t("Середній виграш", "Avg Win", "Ср. выигрыш")}</span>
              <span className="font-mono text-green-400">{long.avgWin > 0 ? `+${long.avgWin.toFixed(2)}` : '0.00'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Середній збиток", "Avg Loss", "Ср. убыток")}</span>
              <span className="font-mono text-red-400">{long.avgLoss.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Загальна прибутковість", "Total Return", "Общая доходность")}</span>
              <span className={`font-mono font-bold ${long.ret >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {long.ret > 0 ? '+' : ''}{(long.ret * 100).toFixed(2)}%
              </span>
            </div>
          </div>
        </div>
        
        <div className="rounded-xl bg-panel p-4 sm:p-6">
           <h3 className="mb-2 text-sm font-bold uppercase tracking-wider text-soft">
            {t("Параметри ризику", "Risk Parameters", "Параметры риска")}
          </h3>
          <div className="space-y-2 text-sm">
             <div className="flex justify-between">
              <span className="text-soft">{t("Середній час у позиції", "Avg Hold Time", "Ср. время в позиции")}</span>
              <span className="font-mono text-ink">{held.toFixed(2)} days</span>
            </div>
            <div className="flex justify-between">
              <span className="text-soft">{t("Кількість днів тесту", "Test Days", "Дней теста")}</span>
              <span className="font-mono text-ink">{x.days.length}</span>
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
