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
/** The same colour always means the same rules. */
const COLOR = { rebound: "#4fb286", after: "#d97f4e", bold: "#d65fa8", before: "#c4b8c2" };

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

  type Col = { key: keyof typeof COLOR; name: string; short: string; o: Outcome };
  const col = (key: Col["key"], o: Outcome): Col => ({ key, o, name: { rebound: t("Відскок", "Rebound"), after: t("Обережний тренд", "Careful trend"), bold: t("Сміливий тренд", "Bold trend"), before: t("Перші правила", "First rules") }[key], short: { rebound: t("Відскок", "Rebound"), after: t("Обережний", "Careful"), bold: t("Сміливий", "Bold"), before: t("Перші", "First") }[key] });
  const cols = span === "unseen" ? [col("rebound", x.unseen)] : [col("rebound", x.rebound[span]), col("after", x.after[span]), col("bold", x.bold[span]), col("before", x.before[span])];
  const main = cols[0].o;
  const title = x.unseen.ret > 0 ? t("Невеликий плюс, ще не доведений", "A small gain, not proven yet") : t("Прибутку поки немає", "No profit so far");
  const per = (f: (o: Outcome) => React.ReactNode) => cols.map((c) => f(c.o));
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
    <Page title={title}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">{t(`Новий рахунок торгує стилем «Відскок»: купує ліквідні монети після різкого падіння і продає за добу. Його підібрано на листопаді й грудні, а потім один раз запущено на ${dates(x.unseen)}, які ми до того не бачили. Старт $10 000, комісії враховано.`, `A new account trades the rebound style: it buys liquid coins after a sharp fall and sells a day later. It was tuned on November and December, then run once on ${dates(x.unseen)}, which had not been seen before. Start of $10,000, fees included.`)}</p>
      <Tabs className="border-b border-line" label={t("Період", "Period")} value={span} onChange={setSpan} items={[["unseen" as const, dates(x.unseen)], ...SPANS.map((k) => [k, dates(x.after[k])] as [Span, string])]} />
      <p className="mb-0 mt-4 text-soft">{span === "unseen" ? t("Чесна перевірка: ці місяці не використовували для підбору.", "A fair test: these months were not used for tuning.") : t("На цих тижнях «Відскок» підбирали, тож його результат тут прикрашений.", "The rebound style was tuned on these weeks, so its result here is flattered.")}</p>
      <div className="my-6 flex flex-wrap gap-x-10 gap-y-4">
        {[...cols.map((c) => [c.name, c.o.ret] as const), [t("Просто тримати SOL", "Simply holding SOL"), main.hold] as const].map(([k, v]) => <div key={k}><div className="text-soft">{k}</div><div className={cx("num display text-[clamp(28px,3.1vw,42px)] leading-tight", tone(v))}>{signedPct(lang, v)}</div></div>)}
      </div>
      <TimeChart title={t("Вартість рахунку", "Account value")} height={320} times={main.curve.map((p) => p.t)} lines={[...cols.map((c) => ({ name: c.name, color: COLOR[c.key], values: c.o.curve.map((p) => p.bot) })), { name: t("Тримати SOL", "Hold SOL"), color: "#4a90e0", dash: true, values: main.curve.map((p) => p.hold) }]} />
      <div className="mt-9 grid gap-x-14 gap-y-9 lg:grid-cols-2">
        <section><h2 className="m-0 mb-2 text-lg">{t("Цифри", "Figures")}</h2>
          {table(["", ...cols.map((c) => c.short)], [
            [t("Результат", "Result"), ...per((o) => pct(o.ret))],
            [t("Найбільша просадка", "Largest drawdown"), ...per((o) => signedPct(lang, -o.drawdown))],
            [t("Угод", "Trades"), ...per((o) => o.trades)],
            [t("З прибутком", "Winning"), ...per((o) => `${o.wins} ${t("з", "of")} ${o.trades}`)],
            [t("Виграно на $1 програного", "Won per $1 lost"), ...per((o) => `$${num(lang, o.quality.factor, 2)}`)],
            [t("Середній плюс проти середнього мінуса", "Average win against average loss"), ...per((o) => `×${num(lang, o.quality.payoff, 2)}`)],
            [t("Коефіцієнт Шарпа, за рік", "Sharpe ratio, yearly"), ...per((o) => num(lang, o.quality.sharpe, 1))],
            [t("Комісії та вплив на ціну", "Fees and price impact"), ...per((o) => usd(lang, o.costs, 0))],
          ])}
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Звідки взявся результат", "Where the result came from")}</h2>
          {table(["", ...cols.map((c) => c.short)], [
            [t("Ринок: що дав би SOL за ті самі години", "Market: what SOL did in the same hours"), ...per((o) => money(parts(o).market))],
            [t("Витрати на угоди", "Trading costs"), ...per((o) => money(parts(o).costs))],
            [t("Налаштування: вибір пари, входу й виходу", "Settings: choice of pair, entry and exit"), ...per((o) => money(parts(o).own))],
            ...lost.map((v) => [`${t("Збиткових через:", "Losses due to:")} ${verdictText(t, v).toLowerCase()}`, ...per((o) => o.review.count[v])]),
          ])}
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Як змінювалися правила тренду", "How the trend rules changed")}</h2>
          {table([t("Старі правила плюс", "Old rules plus"), ...SPANS.map((k) => day(lang, x.after[k].from))], [[t("нічого", "nothing"), ...SPANS.map((k) => pct(x.before[k].ret))], ...names.map(([k, n]) => [n, ...SPANS.map((s) => pct(x.single[k][s]))]), [t("усе разом", "all of them"), ...SPANS.map((k) => pct(x.sideways[k].ret))], [t("усе, без угод у русі вбік", "all, without sideways trades"), ...SPANS.map((k) => pct(x.six[k].ret))], [t("те саме, до 18 позицій", "the same, up to 18 positions"), ...SPANS.map((k) => pct(x.unguarded[k].ret))], [t("і з відпочинком після збитків (обережний)", "and with the rest after losses (careful)"), ...SPANS.map((k) => pct(x.after[k].ret))], [t("сміливий стиль", "bold style"), ...SPANS.map((k) => pct(x.bold[k].ret))]])}
        </section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Чому цьому не варто вірити на слово", "Why not to take this at face value")}</h2>
          <ul className="m-0 grid list-disc gap-2 pl-5 text-soft">
            <li>{t(`Плюс може бути випадковим. Якби ті самі угоди «Відскоку» за ${dates(x.unseen)} випали в іншому наборі, підсумок був би від ${signedUsd(lang, x.unseen.luck[0])} до ${signedUsd(lang, x.unseen.luck[1])}.`, `The gain may be chance. A different draw of the same rebound trades over ${dates(x.unseen)} would end between ${signedUsd(lang, x.unseen.luck[0])} and ${signedUsd(lang, x.unseen.luck[1])}.`)}</li>
            <li>{t("Умову, яку ми записали наперед, виконано не повністю: у плюсі мало бути більше половини місяців, а вийшла рівно половина. Спрощений розрахунок за тим самим правилом дав +1,5%.", "The condition written down beforehand was not fully met: more than half of the months had to gain, and exactly half did. A simplified calculation of the same rule gave +1.5%.")}</li>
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
    </Page>
  );
}
