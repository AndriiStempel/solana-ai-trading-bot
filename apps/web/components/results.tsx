"use client";

import { useEffect, useState } from "react";
import { day, num, signedPct, signedUsd, monthYear, utcDay, utcTime } from "@/lib/format";
import { ownDays, type Experiment, type Outcome, type Span } from "@/lib/terminal/experiment";
import { verdictText } from "@/lib/terminal/text";
import type { Verdict } from "@/lib/terminal/review";
import { TimeChart } from "./equity";
import { useStore } from "./providers";
import { cx, Page, Skeleton, Tabs, tone } from "./ui";

const SPANS = ["november", "december", "week"] as const;
/** One column per day, whatever the day brought. Bars grow from a shared zero line; the figure stands under each. */
function Days({ days, label }: { days: { t: number; share: number }[]; label: string }) {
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
          <span className="num block text-[13px] text-soft">{utcDay(lang, d.t)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Results() {
  const { t, lang, framed, view } = useStore();
  const [x, setX] = useState<Experiment | null>(null);
  const [failed, setFailed] = useState(false);
  const [span, setSpan] = useState<Span | "unseen" | "long">("unseen");
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json").then((r) => (r.ok ? r.json() : Promise.reject())).then((v: Experiment) => on && (v.unseen?.quality && v.days && v.long ? setX(v) : setFailed(true))).catch(() => on && setFailed(true));
    return () => void (on = false);
  }, [framed]);
  if (failed) return <Page title={t("Перевірка на історії", "Backtest", "Проверка на истории")}><p>{t("Результати не завантажилися. Оновіть сторінку.", "The results did not load. Refresh the page.", "Результаты не загрузились. Обновите страницу.")}</p></Page>;
  if (!x) return <Page title={t("Перевірка на історії", "Backtest", "Проверка на истории")}><Skeleton className="h-80" /></Page>;

  const main = span === "long" ? x.long.rebound : span === "unseen" ? x.unseen : x.rebound[span];
  /* The long period spans two years, so its ends carry the year. */
  const dates = (o: Outcome) => (new Date(o.from).getUTCFullYear() < new Date(o.to).getUTCFullYear() ? `${monthYear(lang, o.from)} – ${monthYear(lang, o.to)}` : `${day(lang, o.from)} – ${day(lang, o.to)}`);
  const pct = (v: number) => <span className={tone(v)}>{signedPct(lang, v)}</span>;
  const table = (head: string[], rows: React.ReactNode[][]) => (
    <div className="overflow-x-auto"><table className="num w-full border-collapse text-left">
      <thead className="text-mute"><tr>{head.map((h, i) => <th key={i} className={cx("py-2 pr-3 font-medium last:pr-0", i > 0 && "text-right")}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, k) => <tr key={k} className="border-t border-line">{r.map((c, i) => <td key={i} className={cx("py-2 pr-3 last:pr-0", i > 0 ? "text-right font-semibold" : "text-soft")}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  );
  const parts = (o: Outcome) => o.review.total;
  const money = (v: number) => <span className="whitespace-nowrap">{signedUsd(lang, v)}</span>;
  const test = x.days.map((d) => ({ t: d.t, share: d.pnl / (d.value - d.pnl) }));
  const last = x.days[x.days.length - 1];
  const held = x.days.reduce((a, d) => a + d.hold, 0) / 10_000;
  const own = view?.mode === "live" ? ownDays(view.state.equity) : [];
  const lost: Verdict[] = ["market", "costs", "early", "pick"];
  const names: [keyof Experiment["single"], string][] = [["sizing", t("Розмір від збитку", "Size from the risk", "Размер по риску")], ["edge", t("Рух перекриває витрати", "Move covers the costs", "Движение покрывает расходы")], ["regime", t("Режим ринку і дві стратегії", "Market regime, two strategies", "Режим рынка и две стратегии")], ["groups", t("Не більше 3 схожих токенів", "At most 3 similar tokens", "Не больше 3 похожих токенов")], ["pace", t("Не більше 8 угод на день", "At most 8 trades a day", "Не больше 8 сделок в день")], ["guards", t("Відпочинок після збитків", "Rest periods", "Паузы для отдыха")]];

  return (
    <Page title={t("Перевірка на минулих місяцях", "Tested on past months", "Проверка на прошлых месяцах")}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">{t(`Бот торгує стилем «Відскок»: купує ліквідну монету після різкого падіння і продає за добу. Якщо з'являється новий сигнал, а місця немає, він закриває найгіршу позицію. Старт $10 000, комісії враховано.`, "The bot trades the rebound style: it buys a liquid coin after a sharp fall and sells a day later. When a new signal finds no room, it closes the weakest position. Start of $10,000, fees included.", `Бот торгует стилем «Отскок»: покупает ликвидную монету после резкого падения и продаёт через сутки. Если появляется новый сигнал, а места нет, он закрывает самую слабую позицию. Старт $10 000, комиссии учтены.`)}</p>
      <section className="mb-9 rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div><h2 className="m-0 text-lg">{t("День за днем від виходу Opus 5.6", "Day by day since Opus 5.6 came out", "День за днём с выхода Opus 5.6")}</h2><p className="mb-0 mt-1 text-soft">{t("Перевірка на минулих цінах, віртуальні $10 000. Зміна за день у %, комісії враховано.", "A test on past prices with a virtual $10,000. Change per day in %, fees included.", "Проверка на прошлых ценах, виртуальные $10 000. Изменение за день в %, комиссии учтены.")}</p></div>
          <dl className="num m-0 flex gap-8">{([[t("Разом", "Total", "Итого"), last.value / 10_000 - 1], [t("Тримати SOL", "Hold SOL", "Держать SOL"), held]] as const).map(([k, v]) => <div key={k}><dt className="text-[15px] text-soft">{k}</dt><dd className={cx("display m-0 text-2xl", tone(v))}>{signedPct(lang, v)}</dd></div>)}</dl>
        </div>
        <Days days={test} label={t("Дні перевірки", "Days of the test", "Дни проверки")} />
        <p className="mb-0 mt-4 max-w-[95ch] text-[15px] text-mute">{t(`Угоди вирішують правила бота, а не Opus 5.6. Період: ${utcTime(lang, x.days[0].t)} – ${utcTime(lang, last.to)} UTC, дні за UTC. Правила частково підбирали на цих днях. Вкладка «${dates(x.after.week)}» нижче починається ${utcTime(lang, x.after.week.from)} UTC і без цін за попередні дні. Тому в ній немає угод 23 грудня, а SOL рахується від іншої ціни.`, `The bot's rules made these trades, not Opus 5.6. Period: ${utcTime(lang, x.days[0].t)} – ${utcTime(lang, last.to)} UTC, days follow UTC. The rules were partly tuned on these days. The ${dates(x.after.week)} tab below starts ${utcTime(lang, x.after.week.from)} UTC without prices from the days before. So it misses the trades of December 23, and SOL is counted from a different price.`, `Сделки выбирали правила бота, а не Opus 5.6. Период: ${utcTime(lang, x.days[0].t)} – ${utcTime(lang, last.to)} UTC, дни по UTC. Правила частично подбирали на этих днях. Вкладка «${dates(x.after.week)}» ниже начинается ${utcTime(lang, x.after.week.from)} UTC и без цен за предыдущие дни. Поэтому в ней нет сделок 23 декабря, а SOL считается от другой цены.`)}</p>
        {own.length > 0 && <div className="mt-6 border-t border-line pt-5"><h3 className="m-0 mb-4 text-base"><span className="text-gain">{t("Наживо.", "Live.", "Вживую.")}</span> {t("Ваш віртуальний рахунок", "Your own virtual account", "Ваш виртуальный счёт")}</h3><Days days={own} label={t("Дні вашого рахунку", "Days of your account", "Дни вашего счёта")} /></div>}
      </section>
      <Tabs className="border-b border-line" label={t("Період", "Period", "Период")} value={span} onChange={setSpan} items={[["long" as const, dates(x.long.rebound)], ["unseen" as const, dates(x.unseen)], ...SPANS.map((k) => [k, dates(x.after[k])] as [Span, string])]} />
      <p className="num mb-0 mt-4 text-[15px] text-mute">{`${t("Точний період:", "Exact period:", "Точный период:")} ${utcTime(lang, main.from)} – ${utcTime(lang, main.to)} UTC`}</p>
      <div className="mb-6 mt-3 grid grid-cols-2 gap-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        {([
          [t("Результат бота", "Bot's result", "Результат бота"), pct(main.ret), <>{t("тримати SOL:", "holding SOL:", "держать SOL:")} <b className={tone(main.hold)}>{signedPct(lang, main.hold)}</b></>],
          [t("Угод із прибутком", "Winning trades", "Сделок в плюс"), `${Math.round((main.wins / main.trades) * 100)}%`, `${main.wins} ${t("з", "of", "из")} ${main.trades}`],
          [t("Середня угода в плюс", "Average win", "Средняя сделка в плюс"), pct(main.avgWin), <>{t("у мінус:", "average minus:", "в минус:")} <b className="text-loss">{signedPct(lang, main.avgLoss)}</b></>],
          [t("Найбільша просадка", "Largest drawdown", "Наибольшая просадка"), signedPct(lang, -main.drawdown), t("від найкращої точки рахунку", "from the account's best point", "от лучшей точки счёта")],
        ] as [string, React.ReactNode, React.ReactNode][]).map(([k, v, note], i) => <section key={k} className={cx("rounded-xl p-4", i ? "bg-panel" : "bg-violet-deep")}><h2 className="m-0 font-sans text-[15px] font-semibold tracking-normal text-soft">{k}</h2><p className="num display m-0 mt-1 text-[clamp(22px,2.9vw,36px)] leading-tight">{v}</p><p className="num mb-0 mt-1 text-[15px] text-soft">{note}</p></section>)}
      </div>
      <p className="mt-0 max-w-[85ch] text-soft">{span === "long" ? t(`Найдовша перевірка: 17 місяців, погодинні ціни з Binance. Коли правила обирали, цих місяців ще не бачили. У плюсі ${main.months[0]} з ${main.months[1]} місяців.`, `The longest test: 17 months of hourly Binance prices, not seen when the rules were chosen. ${main.months[0]} of ${main.months[1]} months ended higher.`, `Самая длинная проверка: 17 месяцев, почасовые цены с Binance. Когда правила выбирали, этих месяцев ещё не видели. Выше закончились ${main.months[0]} из ${main.months[1]} месяцев.`) : span === "unseen" ? t(`Умови входу до цього періоду не підганяли. Але це ще не доказ: у плюсі ${main.months[0]} місяці з ${main.months[1]}, а правило заміни вибрано з восьми. За 17 місяців до того ті самі правила дали ${signedPct(lang, x.long.rebound.ret)}, а SOL ${signedPct(lang, x.long.rebound.hold)}.`, `This is a simulation, and the entry was not tuned on this period. ${main.months[0]} of ${main.months[1]} months ended higher. The swap rule was picked from eight. Over the 17 months before, the same rules gave ${signedPct(lang, x.long.rebound.ret)} and SOL ${signedPct(lang, x.long.rebound.hold)}.`, `Это симуляция, условия входа под этот период не подгоняли. Выше закончились ${main.months[0]} месяца из ${main.months[1]}. Правило замены выбрано из восьми. За 17 месяцев до этого те же правила дали ${signedPct(lang, x.long.rebound.ret)}, а SOL ${signedPct(lang, x.long.rebound.hold)}.`) : t("На цих тижнях правила підбирали, тож результат тут прикрашений.", "The rules were tuned on these weeks, so treat the figure with care.", "Правила подбирали на этих неделях, поэтому к цифре стоит относиться осторожно.")}</p>
      <TimeChart title={t("Вартість рахунку", "Account value", "Стоимость счёта")} height={300} times={main.curve.map((p) => p.t)} lines={[{ name: t("Бот", "Bot", "Бот"), color: "#4fb286", values: main.curve.map((p) => p.bot) }, { name: t("Тримати SOL", "Hold SOL", "Держать SOL"), color: "#4a90e0", dash: true, values: main.curve.map((p) => p.hold) }]} />
      <div className="mt-9 grid gap-x-14 gap-y-9 lg:grid-cols-2">
        <section><h2 className="m-0 mb-2 text-lg">{t("Усі періоди поруч", "All periods side by side", "Все периоды рядом")}</h2>
          {table(["", t("Бот", "Bot", "Бот"), "SOL", t("Обережний", "Careful", "Осторожный"), t("Сміливий", "Bold", "Смелый")], [[dates(x.long.rebound), pct(x.long.rebound.ret), pct(x.long.rebound.hold), pct(x.long.careful), pct(x.long.bold)], [dates(x.unseen), pct(x.unseen.ret), pct(x.unseen.hold), "–", "–"], ...SPANS.map((k) => [dates(x.after[k]), pct(x.rebound[k].ret), pct(x.after[k].hold), pct(x.after[k].ret), pct(x.bold[k].ret)])])}
          <p className="mb-0 mt-2 text-[15px] text-mute">{t("«Обережний» і «Сміливий» купують ріст. Їх можна ввімкнути в налаштуваннях, але вони програвали частіше.", "Careful and Bold buy rises. You can choose them in Settings.", "«Осторожный» и «Смелый» покупают рост. Их можно включить в настройках.")}</p>
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Звідки взявся результат", "Where the result came from", "Откуда взялся результат")}</h2>
          {table(["", t("Бот", "Bot", "Бот")], [
            [t("Ринок: що дав би SOL за ті самі години", "Market: what SOL did in the same hours", "Рынок: что дал бы SOL за те же часы"), money(parts(main).market)],
            [t("Комісії та вплив на ціну", "Fees and price impact", "Комиссии и влияние на цену"), money(parts(main).costs)],
            [t("Вибір пари, входу й виходу", "Choice of pair, entry and exit", "Выбор пары, входа и выхода"), money(parts(main).own)],
            [t("Виграно на $1 програного", "Won per $1 lost", "Выиграно на $1 проигранного"), `$${num(lang, main.quality.factor, 2)}`],
            [t("Коефіцієнт Шарпа, за рік", "Sharpe ratio, yearly", "Коэффициент Шарпа, за год"), num(lang, main.quality.sharpe, 1)],
            ...lost.map((v) => [`${t("Збиткових через:", "Minus trades, cause:", "В минус, причина:")} ${verdictText(t, v).toLowerCase()}`, main.review.count[v]]),
          ])}
        </section>
        <section className="lg:col-span-2"><h2 className="m-0 mb-2 text-lg">{t("Що варто знати перед тим, як довіряти", "How to read these figures", "Как читать эти цифры")}</h2>
          <ul className="m-0 grid list-disc gap-x-14 gap-y-2 pl-5 text-soft lg:grid-cols-2">
            <li>{t(`Плюс може бути випадковим. Якби ті самі угоди за ${dates(x.unseen)} випали в іншому наборі, підсумок був би від ${signedUsd(lang, x.unseen.luck[0])} до ${signedUsd(lang, x.unseen.luck[1])}.`, `Past results do not guarantee profit. A different draw of the same trades over ${dates(x.unseen)} would end between ${signedUsd(lang, x.unseen.luck[0])} and ${signedUsd(lang, x.unseen.luck[1])}.`, `Прошлый результат не гарантирует прибыли. При другом наборе тех же сделок за ${dates(x.unseen)} итог был бы от ${signedUsd(lang, x.unseen.luck[0])} до ${signedUsd(lang, x.unseen.luck[1])}.`)}</li>
            <li>{t(`Без заміни найгіршої позиції той самий період дав ${signedPct(lang, x.kept)}. Замін було лише 13, тому різниця теж може бути випадковою.`, `Without swapping the weakest position the same period gave ${signedPct(lang, x.kept)}. There were only 13 swaps, so the difference may be chance.`, `Без замены самой слабой позиции тот же период дал ${signedPct(lang, x.kept)}. Замен было всего 13, поэтому разница может быть случайной.`)}</li>
            <li>{t(`Щоб мати понад 65% угод у плюс, перебрали 1316 варіантів. Найкращий із ближчою ціллю +3% за ${dates(x.long.rebound)} дав ${Math.round((x.long.near.wins / x.long.near.trades) * 100)}% угод у плюс і ${signedPct(lang, x.long.near.ret)} загалом, тому бот його не використовує.`, `1,316 variants were tried for a win rate above 65%. The best one with a closer +3% target won ${Math.round((x.long.near.wins / x.long.near.trades) * 100)}% of its trades over ${dates(x.long.rebound)} and ended at ${signedPct(lang, x.long.near.ret)}, so the bot does not use it.`, `Чтобы больше 65% сделок закрывались в плюс, перебрали 1316 вариантов. Лучший с более близкой целью +3% за ${dates(x.long.rebound)} дал ${Math.round((x.long.near.wins / x.long.near.trades) * 100)}% сделок в плюс и ${signedPct(lang, x.long.near.ret)} в итоге, поэтому бот его не использует.`)}</li>
            <li>{t("Для цих місяців є лише годинні свічки, рух усередині години відтворено приблизно.", "Only hourly candles exist for these months, so movement inside an hour is approximated.", "Для этих месяцев есть только часовые свечи, движение внутри часа воспроизведено приблизительно.")}</li>
            <li>{t("Бот завжди тримає частину грошей у USDC. Тому в падінні він обходить SOL уже через це, а в рості відстає.", "The bot always keeps part of the money in USDC. That alone beats SOL in a fall and trails it in a rise.", "Бот всегда держит часть денег в USDC. Поэтому на падении он обходит SOL уже за счёт этого, а на росте отстаёт.")}</li>
            <li>{t("Менше $1 виграного на $1 програного означає збиток, як і коефіцієнт Шарпа нижче нуля. Він дуже приблизний.", "More than $1 won per $1 lost means a plus. The Sharpe ratio is a rough figure.", "Если выиграно больше $1 на $1 проигранного, итог в плюсе. Коэффициент Шарпа очень приблизительный.")}</li>
            <li>{t("Інший місяць може дати протилежний результат.", "Another month could show a different result.", "Другой месяц может дать другой результат.")}</li>
            <li>{t(`Взято ${x.pairs} пар, відібраних за сьогоднішнім об'ємом. Токени, що тим часом згасли, сюди не потрапили, і це прикрашає всі результати.`, `The ${x.pairs} pairs were chosen by today's volume. Tokens that faded in the meantime are missing, which flatters all the results.`, `Взято ${x.pairs} пар, отобранных по сегодняшнему объёму. Токены, которые за это время угасли, сюда не попали, и это приукрашивает все результаты.`)}</li>
            <li>{t("Глибину ринку знято один раз, у минулому вона була іншою. Рух усередині 15-хвилинної свічки відтворено приблизно.", "Market depth was captured once and was different in the past. Movement inside a 15-minute candle is approximated.", "Глубину рынка сняли один раз, в прошлом она была другой. Движение внутри 15-минутной свечи воспроизведено приблизительно.")}</li>
            <li>{t("Рішення приймаються лише за закритими свічками, майбутніх цін бот не бачить.", "Decisions use closed candles only, so the bot never sees future prices.", "Решения принимаются только по закрытым свечам, будущих цен бот не видит.")}</li>
          </ul>
        </section>
      </div>
      <details className="mt-9 border-t border-line pt-2">
        <summary className="min-h-11 cursor-pointer py-2.5 text-lg font-semibold text-soft">{t("Як змінювалися правила тренду", "How the trend rules changed", "Как менялись правила тренда")}</summary>
        {table([t("Старі правила плюс", "Old rules plus", "Старые правила плюс"), ...SPANS.map((k) => day(lang, x.after[k].from))], [[t("нічого", "nothing", "ничего"), ...SPANS.map((k) => pct(x.before[k].ret))], ...names.map(([k, n]) => [n, ...SPANS.map((s) => pct(x.single[k][s]))]), [t("усе разом", "all of them", "всё вместе"), ...SPANS.map((k) => pct(x.sideways[k].ret))], [t("усе, без угод у русі вбік", "all, without sideways trades", "всё, без сделок в боковике"), ...SPANS.map((k) => pct(x.six[k].ret))], [t("те саме, до 18 позицій", "the same, up to 18 positions", "то же, до 18 позиций"), ...SPANS.map((k) => pct(x.unguarded[k].ret))], [t("і з відпочинком після збитків (обережний)", "and with rest periods (careful)", "и с паузами для отдыха (осторожный)"), ...SPANS.map((k) => pct(x.after[k].ret))], [t("сміливий стиль", "bold style", "смелый стиль"), ...SPANS.map((k) => pct(x.bold[k].ret))]])}
      </details>
    </Page>
  );
}
