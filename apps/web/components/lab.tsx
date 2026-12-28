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
  const about = t(`Купує лише монету, яка пройшла всі шість перевірок: ліквідність заблоковано, додрукувати не можна, у 10 найбільших власників менше 20%, пробний продаж проходить, ліквідності понад $20 тис, пов'язані гаманці тримають менше 15%. Якщо щось невідомо, це «ні». Продає після відкату на ${LAB.trail * 100}% від найвищої ціни, тож звичайний збиток близько ${LAB.trail * 100}%. Стоп −${LAB.stop * 100}% спрацьовує, коли ціна падає стрибком. Ціль +${LAB.take * 100}%.`, `Buys only a coin that passes all six checks: liquidity locked, no more can be minted, top 10 holders under 20%, a test sale goes through, liquidity over $20K, linked wallets hold under 15%. Unknown means no. Sells after a ${LAB.trail * 100}% fall from the highest price, so the usual loss is about ${LAB.trail * 100}%. The −${LAB.stop * 100}% stop is for a sudden drop. Target +${LAB.take * 100}%.`);
  if (!s) {
    return (
      <section className="rounded-xl bg-panel p-5 sm:p-6">
        <h2 className={h2}>{t("Окремий рахунок для нових монет", "A separate account for new coins")}</h2>
        <p className="max-w-[76ch] text-soft">{about}</p>
        <p className="max-w-[76ch] text-soft">{t("Це дослід, щоб побачити, чи працює така торгівля. Він може втратити більшу частину суми. Гроші віртуальні, основний рахунок не зачіпає.", "This is an experiment to see whether such trading works. It can lose most of the sum. The money is virtual and the main account is untouched.")}</p>
        <Button disabled={away} onClick={() => lab.start()}>{t(`Запустити з ${usd(lang, LAB.start, 0)}`, `Start with ${usd(lang, LAB.start, 0)}`)}</Button>
      </section>
    );
  }
  const skip: Record<Skip, string> = {
    lp: t("ліквідність не заблоковано", "liquidity is not locked"), mint: t("можна додрукувати", "more can be minted"), top10: t("забагато в 10 найбільших власників", "top 10 holders own too much"), sell: t("пробний продаж не пройшов", "the test sale failed"), liq: t("мало ліквідності", "too little liquidity"), bundle: t("багато в пов'язаних гаманців", "linked wallets hold too much"),
    quiet: t("замало угод", "too few trades"), falling: t("ціна не росте", "the price is not rising"), slots: t("немає вільного місця", "no free slot"), source: t("джерело не відповіло", "a source did not answer"),
  };
  const exit: Record<Exit, string> = { stop: t("стоп", "stop"), trail: t("відкат від найвищої ціни", "fell from its high"), take: t("ціль", "target"), creator: t("творець продає", "the creator is selling"), fading: t("рух згасає", "the move is fading"), gone: t("ціна зникла", "the price is gone"), manual: t("вручну", "by hand") };
  const value = labValue(s);
  const wins = s.closed.filter((c) => c.pnl > 0).length;
  const stats: [string, string, string?][] = [
    [t("На рахунку", "Account"), usd(lang, value)], [t("Результат", "Result"), signedUsd(lang, value - LAB.start), tone(value - LAB.start)],
    [t("Закрито з прибутком", "Closed with profit"), s.closed.length ? `${wins} ${t("з", "of")} ${s.closed.length}` : "–"], [t("Перевірено монет", "Coins checked"), num(lang, s.checked, 0)],
  ];
  const line = "flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3";
  return (
    <section className="rounded-xl bg-panel p-5 sm:p-6" data-testid="lab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={h2}>{t("Рахунок для нових монет", "New coins account")}</h2>
        <div className="flex flex-wrap gap-2">
          <Button look="quiet" disabled={away} onClick={() => (s.running ? lab.pause() : lab.start())}>{s.running ? t("Не купувати нових", "Stop buying") : t("Продовжити", "Resume")}</Button>
          <Button look={sure ? "danger" : "quiet"} disabled={away} onBlur={() => setSure(false)} onClick={() => (sure ? (lab.reset(), setSure(false)) : setSure(true))}>{sure ? t("Стерти все?", "Erase all?") : t("Почати знову", "Start over")}</Button>
        </div>
      </div>
      <p className="mb-0 mt-1 text-[15px] text-mute">{t(`Гроші віртуальні, від ${dateTime(lang, s.startedAt)}. Працює, поки сайт відкрито.`, `Virtual money, since ${dateTime(lang, s.startedAt)}. Works while the site is open.`)}</p>
      <div className="my-5 flex flex-wrap gap-x-12 gap-y-4">{stats.map(([k, v, c]) => <div key={k}><div className="text-soft">{k}</div><div className={cx("num display text-[clamp(22px,2.6vw,30px)] leading-tight", c)}>{v}</div></div>)}</div>
      <Tabs className="border-b border-line" label={t("Що показати", "What to show")} value={tab} onChange={setTab} items={[["open", `${t("Відкриті", "Open")} ${s.open.length}`], ["closed", `${t("Закриті", "Closed")} ${s.closed.length}`], ["notes", t("Перевірки", "Checks")]]} />
      {tab === "open" && (s.open.length ? <ul className="m-0 list-none divide-y divide-line p-0">{s.open.map((p) => {
        const pnl = p.units * p.price - p.cost;
        return <li key={p.mint} className={line}><span className="min-w-28"><b className="block text-lg leading-tight">{p.sym}</b><span className="num text-[15px] text-mute">{time(lang, p.openedAt)}</span></span><span className="num text-soft">{price(lang, p.entry)} → {price(lang, p.price)}</span><b className={cx("num", tone(pnl))}>{signedUsd(lang, pnl)} ({signedPct(lang, pnl / p.cost, 1)})</b><Button look="quiet" className="!min-h-10 !px-4" disabled={away || selling === p.mint} onClick={() => { setSelling(p.mint); void lab.sellNow(p.mint).then((ok) => (ok ? say("plain", t(`${p.sym} продано`, `${p.sym} sold`)) : say("loss", t("Продати не вдалося. Оновіть сторінку.", "The sale did not go through. Refresh the page.")))).finally(() => setSelling(null)); }}>{t("Продати", "Sell")}</Button></li>;
      })}</ul> : <Empty>{s.running ? t("Ще нічого не куплено. Більшість монет не проходить перевірку, і це нормально.", "Nothing bought yet. Most coins fail the checks, and that is fine.") : t("Відкритих монет немає.", "No open coins.")}</Empty>)}
      {tab === "closed" && (s.closed.length ? <ul className="m-0 max-h-96 list-none divide-y divide-line overflow-y-auto p-0">{s.closed.map((p) => <li key={`${p.mint}${p.closedAt}`} className={line}><span className="min-w-28"><b className="block text-lg leading-tight">{p.sym}</b><span className="num text-[15px] text-mute">{dateTime(lang, p.closedAt)}</span></span><span className="text-soft">{exit[p.reason]}</span><b className={cx("num", tone(p.pnl))}>{signedUsd(lang, p.pnl)} ({signedPct(lang, p.pnl / p.cost, 1)})</b></li>)}</ul> : <Empty>{t("Закритих угод ще немає.", "No closed trades yet.")}</Empty>)}
      {tab === "notes" && (s.notes.length ? <ul className="m-0 max-h-96 list-none divide-y divide-line overflow-y-auto p-0">{s.notes.map((n) => <li key={`${n.mint}${n.t}`} className={line}><span><span className="num mr-3 text-mute">{time(lang, n.t)}</span><b>{n.sym}</b></span><span className={n.skip ? "text-soft" : "font-semibold text-gain"}>{n.skip ? `${t("ні", "no")}: ${skip[n.skip]}` : t("куплено", "bought")}</span></li>)}</ul> : <Empty>{t("Перша перевірка триває.", "The first check is under way.")}</Empty>)}
      <details className="mt-4 text-soft"><summary className="cursor-pointer font-semibold">{t("Правила цього рахунку", "Rules of this account")}</summary><p className="mb-0 max-w-[76ch]">{about} {t("Також виходить, коли творець продає або продажі переважають і ціна падає 5 хвилин. Тримає до 10 монет, на кожну десята частина рахунку. Дивиться монети віком від 5 хвилин до доби. Якщо сайт було закрито, продаж відбувається за ціною на момент повернення, навіть коли вона вже нижча за стоп.", "It also sells when the creator sells, or when sales prevail and the price falls for 5 minutes. Up to 10 coins, a tenth of the account each. It looks at coins from 5 minutes to a day old. If the site was closed, the sale happens at the price on return, even when that is already below the stop.")}</p></details>
    </section>
  );
}
