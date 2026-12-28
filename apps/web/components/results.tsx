"use client";

import { useEffect, useState } from "react";
import { day, num, signedPct, signedUsd } from "@/lib/format";
import type { Experiment, Outcome, Span } from "@/lib/terminal/experiment";
import { verdictText } from "@/lib/terminal/text";
import type { Verdict } from "@/lib/terminal/review";
import { TimeChart } from "./equity";
import { useStore } from "./providers";
import { cx, Page, Skeleton, Tabs, tone } from "./ui";

const SPANS = ["november", "december", "week"] as const;
export function Results() {
  const { t, lang, framed } = useStore();
  const [x, setX] = useState<Experiment | null>(null);
  const [failed, setFailed] = useState(false);
  const [span, setSpan] = useState<Span | "unseen">("unseen");
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json").then((r) => (r.ok ? r.json() : Promise.reject())).then((v: Experiment) => on && (v.unseen?.quality ? setX(v) : setFailed(true))).catch(() => on && setFailed(true));
    return () => void (on = false);
  }, [framed]);
  if (failed) return <Page title={t("Перевірка на історії", "Backtest")}><p>{t("Результати не завантажилися. Оновіть сторінку.", "The results did not load. Refresh the page.")}</p></Page>;
  if (!x) return <Page title={t("Перевірка на історії", "Backtest")}><Skeleton className="h-80" /></Page>;

  const main = span === "unseen" ? x.unseen : x.rebound[span];
  const dates = (o: Outcome) => `${day(lang, o.from)} – ${day(lang, o.to)}`;
  const pct = (v: number) => <span className={tone(v)}>{signedPct(lang, v)}</span>;
  const table = (head: string[], rows: React.ReactNode[][]) => (
    <div className="overflow-x-auto"><table className="num w-full border-collapse text-left">
      <thead className="text-mute"><tr>{head.map((h, i) => <th key={i} className={cx("py-2 pr-3 font-medium last:pr-0", i > 0 && "text-right")}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, k) => <tr key={k} className="border-t border-line">{r.map((c, i) => <td key={i} className={cx("py-2 pr-3 last:pr-0", i > 0 ? "text-right font-semibold" : "text-soft")}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  );
  const parts = (o: Outcome) => o.review.total;
  const money = (v: number) => <span className="whitespace-nowrap">{signedUsd(lang, v)}</span>;
  const lost: Verdict[] = ["market", "costs", "early", "pick"];
  const names: [keyof Experiment["single"], string][] = [["sizing", t("Розмір від збитку", "Size from the loss")], ["edge", t("Рух перекриває витрати", "Move covers the costs")], ["regime", t("Режим ринку і дві стратегії", "Market regime, two strategies")], ["groups", t("Не більше 3 схожих токенів", "At most 3 similar tokens")], ["pace", t("Не більше 8 угод на день", "At most 8 trades a day")], ["guards", t("Відпочинок після збитків", "Rest after losses")]];

  return (
    <Page title={t("Перевірка на минулих місяцях", "Tested on past months")}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">{t(`Бот торгує стилем «Відскок»: купує ліквідну монету після різкого падіння і продає за добу. Якщо з'являється новий сигнал, а місця немає, він закриває найгіршу позицію. Старт $10 000, комісії враховано.`, `The bot trades the rebound style: it buys a liquid coin after a sharp fall and sells a day later. When a new signal finds no room, it closes the worst position. Start of $10,000, fees included.`)}</p>
      <Tabs className="border-b border-line" label={t("Період", "Period")} value={span} onChange={setSpan} items={[["unseen" as const, dates(x.unseen)], ...SPANS.map((k) => [k, dates(x.after[k])] as [Span, string])]} />
      <div className="my-6 grid grid-cols-2 gap-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        {([
          [t("Результат бота", "Bot's result"), pct(main.ret), <>{t("тримати SOL:", "holding SOL:")} <b className={tone(main.hold)}>{signedPct(lang, main.hold)}</b></>],
          [t("Угод із прибутком", "Winning trades"), `${Math.round((main.wins / main.trades) * 100)}%`, `${main.wins} ${t("з", "of")} ${main.trades}`],
          [t("Середня угода в плюс", "Average win"), pct(main.avgWin), <>{t("у мінус:", "loss:")} <b className="text-loss">{signedPct(lang, main.avgLoss)}</b></>],
          [t("Найбільша просадка", "Largest drawdown"), signedPct(lang, -main.drawdown), t("від найкращої точки рахунку", "from the account's best point")],
        ] as [string, React.ReactNode, React.ReactNode][]).map(([k, v, note], i) => <section key={k} className={cx("rounded-xl p-4", i ? "bg-panel" : "bg-violet-deep")}><h2 className="m-0 font-sans text-[15px] font-semibold tracking-normal text-soft">{k}</h2><p className="num display m-0 mt-1 text-[clamp(22px,2.9vw,36px)] leading-tight">{v}</p><p className="num mb-0 mt-1 text-[15px] text-soft">{note}</p></section>)}
      </div>
      <p className="mt-0 max-w-[85ch] text-soft">{span === "unseen" ? t(`Умови входу до цього періоду не підганяли. Але це ще не доказ: у плюсі ${main.months[0]} місяці з ${main.months[1]}, а правило заміни вибрано з восьми.`, `The entry was not tuned on this period. It is still no proof: ${main.months[0]} of ${main.months[1]} months gained, and the swap rule was picked from eight.`) : t("На цих тижнях правила підбирали, тож результат тут прикрашений.", "The rules were tuned on these weeks, so the result here is flattered.")}</p>
      <TimeChart title={t("Вартість рахунку", "Account value")} height={300} times={main.curve.map((p) => p.t)} lines={[{ name: t("Бот", "Bot"), color: "#4fb286", values: main.curve.map((p) => p.bot) }, { name: t("Тримати SOL", "Hold SOL"), color: "#4a90e0", dash: true, values: main.curve.map((p) => p.hold) }]} />
      <div className="mt-9 grid gap-x-14 gap-y-9 lg:grid-cols-2">
        <section><h2 className="m-0 mb-2 text-lg">{t("Усі періоди поруч", "All periods side by side")}</h2>
          {table(["", t("Бот", "Bot"), "SOL", t("Обережний", "Careful"), t("Сміливий", "Bold")], [[dates(x.unseen), pct(x.unseen.ret), pct(x.unseen.hold), "–", "–"], ...SPANS.map((k) => [dates(x.after[k]), pct(x.rebound[k].ret), pct(x.after[k].hold), pct(x.after[k].ret), pct(x.bold[k].ret)])])}
          <p className="mb-0 mt-2 text-[15px] text-mute">{t("«Обережний» і «Сміливий» купують ріст. Їх можна ввімкнути в налаштуваннях, але вони програвали частіше.", "Careful and Bold buy rises. They can be chosen in Settings, but they lost more often.")}</p>
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Звідки взявся результат", "Where the result came from")}</h2>
          {table(["", t("Бот", "Bot")], [
            [t("Ринок: що дав би SOL за ті самі години", "Market: what SOL did in the same hours"), money(parts(main).market)],
            [t("Комісії та вплив на ціну", "Fees and price impact"), money(parts(main).costs)],
            [t("Вибір пари, входу й виходу", "Choice of pair, entry and exit"), money(parts(main).own)],
            [t("Виграно на $1 програного", "Won per $1 lost"), `$${num(lang, main.quality.factor, 2)}`],
            [t("Коефіцієнт Шарпа, за рік", "Sharpe ratio, yearly"), num(lang, main.quality.sharpe, 1)],
            ...lost.map((v) => [`${t("Збиткових через:", "Losses due to:")} ${verdictText(t, v).toLowerCase()}`, main.review.count[v]]),
          ])}
        </section>
        <section className="lg:col-span-2"><h2 className="m-0 mb-2 text-lg">{t("Що варто знати перед тим, як довіряти", "What to know before you trust it")}</h2>
          <ul className="m-0 grid list-disc gap-x-14 gap-y-2 pl-5 text-soft lg:grid-cols-2">
            <li>{t(`Плюс може бути випадковим. Якби ті самі угоди за ${dates(x.unseen)} випали в іншому наборі, підсумок був би від ${signedUsd(lang, x.unseen.luck[0])} до ${signedUsd(lang, x.unseen.luck[1])}.`, `The gain may be chance. A different draw of the same trades over ${dates(x.unseen)} would end between ${signedUsd(lang, x.unseen.luck[0])} and ${signedUsd(lang, x.unseen.luck[1])}.`)}</li>
            <li>{t(`Без заміни найгіршої позиції той самий період дав ${signedPct(lang, x.kept)}. Замін було лише 13, тому різниця теж може бути випадковою.`, `Without swapping the worst position the same period gave ${signedPct(lang, x.kept)}. There were only 13 swaps, so the difference may be chance too.`)}</li>
            <li>{t("Для цих місяців є лише годинні свічки, рух усередині години відтворено приблизно.", "Only hourly candles exist for these months, so movement inside an hour is approximated.")}</li>
            <li>{t("Бот завжди тримає частину грошей у USDC. Тому в падінні він обходить SOL уже через це, а в рості відстає.", "The bot always keeps part of the money in USDC. That alone beats SOL in a fall and trails it in a rise.")}</li>
            <li>{t("Менше $1 виграного на $1 програного означає збиток, як і коефіцієнт Шарпа нижче нуля. Він дуже приблизний.", "Less than $1 won per $1 lost means a loss, and so does a Sharpe ratio below zero. It is a rough figure.")}</li>
            <li>{t("Інший місяць може дати протилежний результат.", "Another month could show the opposite.")}</li>
            <li>{t(`Взято ${x.pairs} пар, відібраних за сьогоднішнім об'ємом. Токени, що тим часом згасли, сюди не потрапили, і це прикрашає всі результати.`, `The ${x.pairs} pairs were chosen by today's volume. Tokens that faded in the meantime are missing, which flatters all the results.`)}</li>
            <li>{t("Глибину ринку знято один раз, у минулому вона була іншою. Рух усередині 15-хвилинної свічки відтворено приблизно.", "Market depth was captured once and was different in the past. Movement inside a 15-minute candle is approximated.")}</li>
            <li>{t("Рішення приймаються лише за закритими свічками, майбутніх цін бот не бачить.", "Decisions use closed candles only, so the bot never sees future prices.")}</li>
          </ul>
        </section>
      </div>
      <details className="mt-9 border-t border-line pt-2">
        <summary className="min-h-11 cursor-pointer py-2.5 text-lg font-semibold text-soft">{t("Як змінювалися правила тренду", "How the trend rules changed")}</summary>
        {table([t("Старі правила плюс", "Old rules plus"), ...SPANS.map((k) => day(lang, x.after[k].from))], [[t("нічого", "nothing"), ...SPANS.map((k) => pct(x.before[k].ret))], ...names.map(([k, n]) => [n, ...SPANS.map((s) => pct(x.single[k][s]))]), [t("усе разом", "all of them"), ...SPANS.map((k) => pct(x.sideways[k].ret))], [t("усе, без угод у русі вбік", "all, without sideways trades"), ...SPANS.map((k) => pct(x.six[k].ret))], [t("те саме, до 18 позицій", "the same, up to 18 positions"), ...SPANS.map((k) => pct(x.unguarded[k].ret))], [t("і з відпочинком після збитків (обережний)", "and with the rest after losses (careful)"), ...SPANS.map((k) => pct(x.after[k].ret))], [t("сміливий стиль", "bold style"), ...SPANS.map((k) => pct(x.bold[k].ret))]])}
      </details>
    </Page>
  );
}
