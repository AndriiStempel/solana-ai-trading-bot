"use client";

import { useEffect, useState } from "react";
import { day, num, signedPct, signedUsd, usd } from "@/lib/format";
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
  const [span, setSpan] = useState<Span>("november");
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json").then((r) => (r.ok ? r.json() : Promise.reject())).then((v: Experiment) => on && (v.unguarded?.november.quality ? setX(v) : setFailed(true))).catch(() => on && setFailed(true));
    return () => void (on = false);
  }, [framed]);
  if (failed) return <Page title={t("Перевірка на історії", "Backtest")}><p>{t("Результати не завантажилися. Оновіть сторінку.", "The results did not load. Refresh the page.")}</p></Page>;
  if (!x) return <Page title={t("Перевірка на історії", "Backtest")}><Skeleton className="h-80" /></Page>;

  const [before, after] = [x.before[span], x.after[span]];
  const { ret, hold } = x.after.november;
  const title = ret > hold ? t("Бот випередив утримання SOL", "The bot beat holding SOL") : t("Бот відстав від утримання SOL", "The bot trailed holding SOL");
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
  const own = (o: Outcome, k: "trend" | "range") => (o.strategies[k].trades ? <><span className={tone(o.strategies[k].pnl)}>{signedUsd(lang, o.strategies[k].pnl)}</span> <span className="whitespace-nowrap font-normal text-mute">× {o.strategies[k].trades}</span></> : "–");
  const lost: Verdict[] = ["market", "costs", "early", "pick"];
  const names: [keyof Experiment["single"], string][] = [["sizing", t("Розмір від збитку", "Size from the loss")], ["edge", t("Рух перекриває витрати", "Move covers the costs")], ["regime", t("Режим ринку і дві стратегії", "Market regime, two strategies")], ["groups", t("Не більше 3 схожих токенів", "At most 3 similar tokens")], ["pace", t("Не більше 8 угод на день", "At most 8 trades a day")], ["guards", t("Відпочинок після збитків", "Rest after losses")]];

  return (
    <Page title={title}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">{t(`До 18 позицій одночасно бот тримає з 28 грудня, а всі ці тижні ми бачили раніше. Тому чесної перевірки на нових даних для нього ще немає. Правила входу перевірено чесно лише на ${dates(x.after.november)}, тоді бот тримав до 6 позицій. Старт $10 000, Claude участі не брав.`, `The bot has held up to 18 positions since 28 December, and all of these weeks had been seen before. So it has no fair test on new data yet. The entry rules were tested fairly only on ${dates(x.after.november)}, with up to 6 positions. Start of $10,000; Claude took no part.`)}</p>
      <Tabs className="border-b border-line" label={t("Період", "Period")} value={span} onChange={setSpan} items={SPANS.map((k) => [k, dates(x.after[k])])} />
      <div className="my-6 flex flex-wrap gap-x-14 gap-y-4">
        {([[t("Після змін", "After the changes"), after.ret], [t("До змін", "Before"), before.ret], [t("Просто тримати SOL", "Simply holding SOL"), after.hold]] as const).map(([k, v]) => <div key={k}><div className="text-soft">{k}</div><div className={cx("num display text-[clamp(30px,4.4vw,48px)] leading-tight", tone(v))}>{signedPct(lang, v)}</div></div>)}
      </div>
      <TimeChart title={t("Вартість рахунку", "Account value")} height={320} times={after.curve.map((p) => p.t)} lines={[{ name: t("Після змін", "After"), color: "#d97f4e", values: after.curve.map((p) => p.bot) }, { name: t("До змін", "Before"), color: "#c4b8c2", values: before.curve.map((p) => p.bot) }, { name: t("Тримати SOL", "Hold SOL"), color: "#4a90e0", dash: true, values: after.curve.map((p) => p.hold) }]} />
      <div className="mt-9 grid gap-x-14 gap-y-9 lg:grid-cols-2">
        <section><h2 className="m-0 mb-2 text-lg">{t("До і після", "Before and after")}</h2>
          {table(["", t("До", "Before"), t("Після", "After")], [
            [t("Результат", "Result"), pct(before.ret), pct(after.ret)],
            [t("Найбільша просадка", "Largest drawdown"), signedPct(lang, -before.drawdown), signedPct(lang, -after.drawdown)],
            [t("Угод", "Trades"), before.trades, after.trades],
            [t("З прибутком", "Winning"), `${before.wins} ${t("з", "of")} ${before.trades}`, `${after.wins} ${t("з", "of")} ${after.trades}`],
            [t("Угоди за трендом", "Trend trades"), ...[before, after].map((o) => own(o, "trend"))],
            [t("Угоди в русі вбік", "Sideways trades"), ...[before, after].map((o) => own(o, "range"))],
            [t("Виграно на $1 програного", "Won per $1 lost"), ...[before, after].map((o) => `$${num(lang, o.quality.factor, 2)}`)],
            [t("Середній плюс проти середнього мінуса", "Average win against average loss"), ...[before, after].map((o) => `×${num(lang, o.quality.payoff, 2)}`)],
            [t("Коефіцієнт Шарпа, за рік", "Sharpe ratio, yearly"), ...[before, after].map((o) => num(lang, o.quality.sharpe, 1))],
            [t("Комісії та вплив на ціну", "Fees and price impact"), usd(lang, before.costs, 0), usd(lang, after.costs, 0)],
          ])}
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Звідки взявся результат", "Where the result came from")}</h2>
          {table(["", t("До", "Before"), t("Після", "After")], [
            [t("Ринок: що дав би SOL за ті самі години", "Market: what SOL did in the same hours"), money(parts(before).market), money(parts(after).market)],
            [t("Витрати на угоди", "Trading costs"), money(parts(before).costs), money(parts(after).costs)],
            [t("Налаштування: вибір пари, входу й виходу", "Settings: choice of pair, entry and exit"), money(parts(before).own), money(parts(after).own)],
            ...lost.map((v) => [`${t("Збиткових через:", "Losses due to:")} ${verdictText(t, v).toLowerCase()}`, before.review.count[v], after.review.count[v]]),
          ])}
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Що дає кожна зміна окремо", "What each change does by itself")}</h2>
          {table([t("Старі правила плюс", "Old rules plus"), ...SPANS.map((k) => day(lang, x.after[k].from))], [[t("нічого", "nothing"), ...SPANS.map((k) => pct(x.before[k].ret))], ...names.map(([k, n]) => [n, ...SPANS.map((s) => pct(x.single[k][s]))]), [t("усе разом", "all of them"), ...SPANS.map((k) => pct(x.sideways[k].ret))], [t("усе, без угод у русі вбік", "all, without sideways trades"), ...SPANS.map((k) => pct(x.six[k].ret))], [t("те саме, до 18 позицій", "the same, up to 18 positions"), ...SPANS.map((k) => pct(x.unguarded[k].ret))], [t("і з відпочинком після збитків (зараз)", "and with the rest after losses (now)"), ...SPANS.map((k) => pct(x.after[k].ret))]])}
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Чому цьому не варто вірити на слово", "Why not to take this at face value")}</h2>
          <ul className="m-0 grid list-disc gap-2 pl-5 text-soft">
            <li>{t(`Результат після змін може бути везінням. Якби ті самі угоди випали в іншому наборі, підсумок був би від ${signedUsd(lang, after.luck[0])} до ${signedUsd(lang, after.luck[1])}.`, `The result after the changes could be luck. A different draw of the same trades would end between ${signedUsd(lang, after.luck[0])} and ${signedUsd(lang, after.luck[1])}.`)}</li>
            <li>{t("Бот завжди тримає частину грошей у USDC. Тому в падінні він обходить SOL уже через це, а в рості відстає.", "The bot always keeps part of the money in USDC. That alone beats SOL in a fall and trails it in a rise.")}</li>
            <li>{t("Менше $1 виграного на $1 програного означає збиток, як і коефіцієнт Шарпа нижче нуля. За кілька тижнів він дуже приблизний.", "Less than $1 won per $1 lost means a loss, and so does a Sharpe ratio below zero. Over a few weeks it is very rough.")}</li>
            <li>{t("Сім тижнів це мало. Інший місяць може дати протилежний результат.", "Seven weeks is short. Another month could show the opposite.")}</li>
            <li>{t(`Взято ${x.pairs} пар, відібраних за сьогоднішнім об'ємом. Токени, що тим часом згасли, сюди не потрапили, і це прикрашає обидва результати.`, `The ${x.pairs} pairs were chosen by today's volume. Tokens that faded in the meantime are missing, which flatters both results.`)}</li>
            <li>{t("Глибину ринку знято один раз, у минулому вона була іншою. Рух усередині 15-хвилинної свічки відтворено приблизно.", "Market depth was captured once and was different in the past. Movement inside a 15-minute candle is approximated.")}</li>
            <li>{t("Рішення приймаються лише за закритими свічками, майбутніх цін бот не бачить.", "Decisions use closed candles only, so the bot never sees future prices.")}</li>
          </ul>
        </section>
      </div>
    </Page>
  );
}
