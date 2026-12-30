"use client";

import { useState } from "react";
import type { BrowserBackend } from "@/lib/client/market";
import { dateTime, num, price, signedPct, signedUsd, time, usd } from "@/lib/format";
import { LAB, labValue, type Exit, type Skip } from "@/lib/market/lab";
import { useStore } from "./providers";
import { Button, cx, Empty, Tabs, tone } from "./ui";

/** The separate virtual account that buys coins in their first day by six strict checks. */
export function LabPanel({ backend }: { backend: BrowserBackend }) {
  const { t, lang, say, view } = useStore();
  const [tab, setTab] = useState<"open" | "closed" | "notes">("open");
  const [selling, setSelling] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const { lab } = backend;
  /* Another tab runs the account now, so nothing here would have an effect. */
  const away = view?.problem === "elsewhere";
  const s = lab.state;
  const h2 = "m-0 text-xl";
  const about = t(`Купує лише монету, яка пройшла всі шість перевірок: ліквідність заблоковано, додрукувати не можна, у 10 найбільших власників менше 20%, пробний продаж проходить, ліквідності понад $20 тис, пов'язані гаманці тримають менше 15%. Якщо щось невідомо, це «ні». Продає після відкату на ${LAB.trail * 100}% від найвищої ціни, тож звичайний збиток близько ${LAB.trail * 100}%. Стоп −${LAB.stop * 100}% спрацьовує, коли ціна падає стрибком. Ціль +${LAB.take * 100}%.`, `Buys only a coin that passes all six checks: liquidity locked, no more can be minted, top 10 holders under 20%, a test sale goes through, liquidity over $20K, linked wallets hold under 15%. Unknown means no. Sells after a ${LAB.trail * 100}% fall from the highest price. The −${LAB.stop * 100}% stop is for a sudden drop. Target +${LAB.take * 100}%.`, `Покупает только монету, которая прошла все шесть проверок: ликвидность заблокирована, допечатать нельзя, у 10 крупнейших владельцев меньше 20%, пробная продажа проходит, ликвидности больше $20 тыс, связанные кошельки держат меньше 15%. Если что-то неизвестно, это «нет». Продаёт после отката на ${LAB.trail * 100}% от самой высокой цены. Стоп −${LAB.stop * 100}% срабатывает, когда цена падает скачком. Цель +${LAB.take * 100}%.`);
  if (!s) {
    return (
      <section className="rounded-xl bg-panel p-5 sm:p-6">
        <h2 className={h2}>{t("Окремий рахунок для нових монет", "A separate account for new coins", "Отдельный счёт для новых монет")}</h2>
        <p className="max-w-[76ch] text-soft">{about}</p>
        <p className="max-w-[76ch] text-soft">{t("Це дослід, щоб побачити, чи працює така торгівля. Він може втратити більшу частину суми. Режим Paper Trading, основний рахунок не зачіпає.", "This is a high-risk experiment. It runs in Paper Trading mode and the main account is untouched.", "Это эксперимент с высоким риском. Режим Paper Trading, основной счёт не затрагивается.")}</p>
        <Button disabled={away} onClick={() => lab.start()}>{t(`Запустити з ${usd(lang, LAB.start, 0)}`, `Start with ${usd(lang, LAB.start, 0)}`, `Запустить с ${usd(lang, LAB.start, 0)}`)}</Button>
      </section>
    );
  }
  const skip: Record<Skip, string> = {
    lp: t("ліквідність не заблоковано", "liquidity is not locked", "ликвидность не заблокирована"), mint: t("можна додрукувати", "more can be minted", "можно допечатать"), top10: t("забагато в 10 найбільших власників", "top 10 holders own too much", "слишком много у 10 крупнейших владельцев"), sell: t("пробний продаж не пройшов", "the test sale failed", "пробная продажа не прошла"), liq: t("мало ліквідності", "too little liquidity", "мало ликвидности"), bundle: t("багато в пов'язаних гаманців", "linked wallets hold too much", "много у связанных кошельков"),
    quiet: t("замало угод", "too few trades", "мало сделок"), falling: t("ціна не росте", "the price is not rising", "цена не растёт"), slots: t("немає вільного місця", "no free slot", "нет свободного места"), source: t("джерело не відповіло", "a source did not answer", "источник не ответил"),
  };
  const exit: Record<Exit, string> = { stop: t("стоп", "stop", "стоп"), trail: t("відкат від найвищої ціни", "fell from its high", "откат от самой высокой цены"), take: t("ціль", "target", "цель"), creator: t("творець продає", "the creator is selling", "создатель продаёт"), fading: t("рух згасає", "the move is fading", "движение угасает"), gone: t("ціна зникла", "the price is gone", "цена пропала"), manual: t("вручну", "by hand", "вручную") };
  const value = labValue(s);
  const wins = s.closed.filter((c) => c.pnl > 0).length;
  const stats: [string, string, string?][] = [
    [t("На рахунку", "Account", "На счёте"), usd(lang, value)], [t("Результат", "Result", "Результат"), signedUsd(lang, value - LAB.start), tone(value - LAB.start)],
    [t("Закрито з прибутком", "Closed with profit", "Закрыто в плюс"), s.closed.length ? `${wins} ${t("з", "of", "из")} ${s.closed.length}` : "–"], [t("Перевірено монет", "Coins checked", "Проверено монет"), num(lang, s.checked, 0)],
  ];
  const line = "flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3";
  return (
    <section className="rounded-xl bg-panel p-5 sm:p-6" data-testid="lab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={h2}>{t("Рахунок для нових монет", "New coins account", "Счёт для новых монет")}</h2>
        <div className="flex flex-wrap gap-2">
          <Button look="quiet" disabled={away} onClick={() => (s.running ? lab.pause() : lab.start())}>{s.running ? t("Не купувати нових", "Stop buying", "Не покупать новые") : t("Продовжити", "Resume", "Продолжить")}</Button>
          <Button look={sure ? "danger" : "quiet"} disabled={away} onBlur={() => setSure(false)} onClick={() => (sure ? (lab.reset(), setSure(false)) : setSure(true))}>{sure ? t("Стерти все?", "Erase all?", "Стереть всё?") : t("Почати знову", "Start over", "Начать заново")}</Button>
        </div>
      </div>
      <p className="mb-0 mt-1 text-[15px] text-mute">{t(`Paper Trading, від ${dateTime(lang, s.startedAt)}. Працює, поки сайт відкрито.`, `Paper Trading, since ${dateTime(lang, s.startedAt)}. Works while the site is open.`, `Paper Trading, с ${dateTime(lang, s.startedAt)}. Работает, пока сайт открыт.`)}</p>
      <div className="my-5 flex flex-wrap gap-x-12 gap-y-4">{stats.map(([k, v, c]) => <div key={k}><div className="text-soft">{k}</div><div className={cx("num display text-[clamp(22px,2.6vw,30px)] leading-tight", c)}>{v}</div></div>)}</div>
      <Tabs className="border-b border-line" label={t("Що показати", "What to show", "Что показать")} value={tab} onChange={setTab} items={[["open", `${t("Відкриті", "Open", "Открытые")} ${s.open.length}`], ["closed", `${t("Закриті", "Closed", "Закрытые")} ${s.closed.length}`], ["notes", t("Перевірки", "Checks", "Проверки")]]} />
      {tab === "open" && (s.open.length ? <ul className="m-0 list-none divide-y divide-line p-0">{s.open.map((p) => {
        const pnl = p.units * p.price - p.cost;
        return <li key={p.mint} className={line}><span className="min-w-28"><b className="block text-lg leading-tight">{p.sym}</b><span className="num text-[15px] text-mute">{time(lang, p.openedAt)}</span></span><span className="num text-soft">{price(lang, p.entry)} → {price(lang, p.price)}</span><b className={cx("num", tone(pnl))}>{signedUsd(lang, pnl)} ({signedPct(lang, pnl / p.cost, 1)})</b><Button look="quiet" className="!min-h-10 !px-4" disabled={away || selling === p.mint} onClick={() => { setSelling(p.mint); void lab.sellNow(p.mint).then((ok) => (ok ? say("plain", t(`${p.sym} продано`, `${p.sym} sold`, `${p.sym} продано`)) : say("loss", t("Продати не вдалося. Оновіть сторінку.", "The sale did not go through. Refresh the page.", "Продать не удалось. Обновите страницу.")))).finally(() => setSelling(null)); }}>{t("Продати", "Sell", "Продать")}</Button></li>;
      })}</ul> : <Empty>{s.running ? t("Ще нічого не куплено. Більшість монет не проходить перевірку, і це нормально.", "Nothing bought yet. Most coins fail the checks, and that is fine.", "Пока ничего не куплено. Большинство монет не проходит проверку, и это нормально.") : t("Відкритих монет немає.", "No open coins.", "Открытых монет нет.")}</Empty>)}
      {tab === "closed" && (s.closed.length ? <ul className="m-0 max-h-96 list-none divide-y divide-line overflow-y-auto p-0">{s.closed.map((p) => <li key={`${p.mint}${p.closedAt}`} className={line}><span className="min-w-28"><b className="block text-lg leading-tight">{p.sym}</b><span className="num text-[15px] text-mute">{dateTime(lang, p.closedAt)}</span></span><span className="text-soft">{exit[p.reason]}</span><b className={cx("num", tone(p.pnl))}>{signedUsd(lang, p.pnl)} ({signedPct(lang, p.pnl / p.cost, 1)})</b></li>)}</ul> : <Empty>{t("Закритих угод ще немає.", "No closed trades yet.", "Закрытых сделок пока нет.")}</Empty>)}
      {tab === "notes" && (s.notes.length ? <ul className="m-0 max-h-96 list-none divide-y divide-line overflow-y-auto p-0">{s.notes.map((n) => <li key={`${n.mint}${n.t}`} className={line}><span><span className="num mr-3 text-mute">{time(lang, n.t)}</span><b>{n.sym}</b></span><span className={n.skip ? "text-soft" : "font-semibold text-gain"}>{n.skip ? `${t("ні", "no", "нет")}: ${skip[n.skip]}` : t("куплено", "bought", "куплено")}</span></li>)}</ul> : <Empty>{t("Перша перевірка триває.", "The first check is under way.", "Идёт первая проверка.")}</Empty>)}
      <details className="mt-4 text-soft"><summary className="cursor-pointer font-semibold">{t("Правила цього рахунку", "Rules of this account", "Правила этого счёта")}</summary><p className="mb-0 max-w-[76ch]">{about} {t("Також виходить, коли творець продає або продажі переважають і ціна падає 5 хвилин. Тримає до 10 монет, на кожну десята частина рахунку. Дивиться монети віком від 5 хвилин до доби. Якщо сайт було закрито, продаж відбувається за ціною на момент повернення, навіть коли вона вже нижча за стоп.", "It also sells when the creator sells, or when sales prevail and the price falls for 5 minutes. Up to 10 coins, a tenth of the account each. It looks at coins from 5 minutes to a day old. If the site was closed, the sale happens at the price on return, even when that is already below the stop.", "Также выходит, когда создатель продаёт или продажи преобладают и цена падает 5 минут. Держит до 10 монет, на каждую десятая часть счёта. Смотрит монеты возрастом от 5 минут до суток. Если сайт был закрыт, продажа проходит по цене на момент возвращения, даже когда она уже ниже стопа.")}</p></details>
    </section>
  );
}
