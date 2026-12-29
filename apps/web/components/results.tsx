"use client";

import { useEffect, useState } from "react";
import { signedPct, usd, utcDay, utcTime } from "@/lib/format";
import { ownDays, type Experiment } from "@/lib/terminal/experiment";
import { Crossing } from "./crossing";
import { ForwardTest } from "./forward";
import { useStore } from "./providers";
import { cx, Page, Skeleton, tone } from "./ui";

/** One column per day, whatever the day brought. Bars grow from a shared zero line; the figure stands under each. */
function Days({ days, label }: { days: { t: number; share: number; money?: number }[]; label: string }) {
  const { lang } = useStore();
  const up = Math.max(...days.map((d) => d.share), 0);
  const down = Math.max(...days.map((d) => -d.share), 0);
  const all = up + down || 1;
  const part = (n: number) => `${(Math.abs(n) / all) * 100}%`;
  return (
    <ul aria-label={label} className="m-0 flex list-none gap-1 p-0 sm:gap-2">
      {days.map((d) => (
        <li key={d.t} className="min-w-0 max-w-36 flex-1 text-center">
          <div className="relative h-[120px] rounded-md bg-raised/40 sm:h-[150px]">
            <span className="absolute inset-x-0 h-px bg-mute" style={{ top: part(up) }} />
            {d.share !== 0 && <span className={cx("absolute inset-x-[18%]", d.share > 0 ? "rounded-t-[4px] bg-gain" : "rounded-b-[4px] bg-loss")} style={{ height: `max(2px, ${part(d.share)})`, ...(d.share > 0 ? { bottom: part(down) } : { top: part(up) }) }} />}
          </div>
          <b className={cx("num mt-1.5 block text-[13px] leading-tight sm:text-base", tone(d.share))}>{signedPct(lang, d.share).replace("%", "")}</b>
          {d.money !== undefined && <span className="num block text-[12px] text-ink sm:text-[15px]">{usd(lang, d.money)}</span>}
          <span className="num block text-[12px] text-soft sm:text-[13px]">{utcDay(lang, d.t)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Results() {
  const { t, lang, framed, view } = useStore();
  const [x, setX] = useState<Experiment | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json").then((r) => (r.ok ? r.json() : Promise.reject())).then((v: Experiment) => on && (v.days?.length && v.long ? setX(v) : setFailed(true))).catch(() => on && setFailed(true));
    return () => void (on = false);
  }, [framed]);
  if (failed) return <Page title={t("Перевірка на історії", "Backtest", "Проверка на истории")}><p>{t("Результати не завантажилися. Оновіть сторінку.", "The results did not load. Refresh the page.", "Результаты не загрузились. Обновите страницу.")}</p></Page>;
  if (!x) return <Page title={t("Перевірка на історії", "Backtest", "Проверка на истории")}><Skeleton className="h-80" /></Page>;

  const test = x.days.map((d) => ({ t: d.t, share: d.pnl / (d.value - d.pnl), money: d.value / 100 }));
  const last = x.days[x.days.length - 1];
  const held = x.days.reduce((a, d) => a + d.hold, 0) / 10_000;
  const long = x.long.rebound;
  const own = view?.mode === "live" ? ownDays(view.state.equity) : [];

  return (
    <Page title={t("Перевірка на минулих цінах", "Tested on past prices", "Проверка на прошлых ценах")}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">{t(`Бот торгує стилем «Відскок»: купує ліквідну монету після різкого падіння і продає за добу. Якщо з'являється новий сигнал, а місця немає, він закриває найгіршу позицію.`, "The bot trades the rebound style: it buys a liquid coin after a sharp fall and sells a day later. When a new signal finds no room, it closes the weakest position.", `Бот торгует стилем «Отскок»: покупает ликвидную монету после резкого падения и продаёт через сутки. Если появляется новый сигнал, а места нет, он закрывает самую слабую позицию.`)}</p>
      <section className="rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div><h2 className="m-0 text-lg">{t("День за днем від виходу Opus 5.6", "Day by day since Opus 5.6 came out", "День за днём с выхода Opus 5.6")}</h2><p className="mb-0 mt-1 text-soft">{t("Приклад зі стартом $100, комісії враховано. Під кожним днем зміна у % і сума на кінець дня.", "An example starting with $100, fees included. Under each day: the change in % and the sum at its end.", "Пример со стартом $100, комиссии учтены. Под каждым днём изменение в % и сумма в конце дня.")}</p></div>
          <dl className="num m-0 flex flex-wrap gap-x-8 gap-y-2">
            <div><dt className="text-[15px] text-soft">{t("$100 стали", "$100 became", "$100 стали")}</dt><dd className="display m-0 text-2xl">{usd(lang, last.value / 100)}</dd></div>
            {([[t("Разом", "Total", "Итого"), last.value / 10_000 - 1], [t("Тримати SOL", "Hold SOL", "Держать SOL"), held]] as const).map(([k, v]) => <div key={k}><dt className="text-[15px] text-soft">{k}</dt><dd className={cx("display m-0 text-2xl", tone(v))}>{signedPct(lang, v)}</dd></div>)}
          </dl>
          <p className="num m-0 w-full text-ink">{t(`Довга перевірка, січень 2025 – травень 2026: бот ${signedPct(lang, long.ret, 0)}, SOL ${signedPct(lang, long.hold, 0)}.`, `Long test, January 2025 – May 2026: bot ${signedPct(lang, long.ret, 0)}, SOL ${signedPct(lang, long.hold, 0)}.`, `Долгая проверка, январь 2025 – май 2026: бот ${signedPct(lang, long.ret, 0)}, SOL ${signedPct(lang, long.hold, 0)}.`)}</p>
        </div>
        <Days days={test} label={t("Дні перевірки", "Days of the test", "Дни проверки")} />
        <p className="mb-0 mt-4 max-w-[95ch] text-[15px] text-mute">{t(`Угоди вирішують правила бота, а не Opus 5.6. Період: ${utcTime(lang, x.days[0].t)} – ${utcTime(lang, last.to)} UTC, дні за UTC. Рахунок у перевірці мав $10 000, тут його зменшено до $100. Правила частково підбирали на цих днях. У довгій перевірці стиль «Обережний тренд» дав ${signedPct(lang, x.long.careful, 0)}, «Сміливий тренд» ${signedPct(lang, x.long.bold, 0)}. Минулий результат не гарантує прибутку.`, `The bot's rules made these trades, not Opus 5.6. Period: ${utcTime(lang, x.days[0].t)} – ${utcTime(lang, last.to)} UTC, days follow UTC. The tested account held $10,000, scaled here to $100. The rules were partly tuned on these days. In the long test the Careful trend style gave ${signedPct(lang, x.long.careful, 0)} and Bold trend ${signedPct(lang, x.long.bold, 0)}. Past results do not guarantee profit.`, `Сделки выбирали правила бота, а не Opus 5.6. Период: ${utcTime(lang, x.days[0].t)} – ${utcTime(lang, last.to)} UTC, дни по UTC. Счёт в проверке был $10 000, здесь он уменьшен до $100. Правила частично подбирали на этих днях. В долгой проверке стиль «Осторожный тренд» дал ${signedPct(lang, x.long.careful, 0)}, «Смелый тренд» ${signedPct(lang, x.long.bold, 0)}. Прошлый результат не гарантирует прибыли.`)}</p>
        {own.length > 0 && <div className="mt-6 border-t border-line pt-5"><h3 className="m-0 mb-4 text-base"><span className="text-gain">{t("Наживо.", "Live.", "Вживую.")}</span> {t("Ваш віртуальний рахунок", "Your own virtual account", "Ваш виртуальный счёт")}</h3><Days days={own} label={t("Дні вашого рахунку", "Days of your account", "Дни вашего счёта")} /></div>}
      </section>
      <Crossing />
      <ForwardTest />
    </Page>
  );
}
