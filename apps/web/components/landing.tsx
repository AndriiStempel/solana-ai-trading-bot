"use client";

import { Check, Wallet, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { day, short, signedPct } from "@/lib/format";
import type { Experiment, Outcome } from "@/lib/terminal/experiment";
import { phaseText } from "@/lib/terminal/text";
import { Core } from "./core";
import { useStore } from "./providers";
import { Logo } from "./shell";
import { Dialogs } from "./tx-dialogs";
import { buttonClass, cx, tone } from "./ui";

export function Landing() {
  const { t, lang, view, linked, setPanel, framed } = useStore();
  const [past, setPast] = useState<Outcome | null>(null);
  useEffect(() => {
    let on = true;
    fetch(framed ? "experiment.json" : "/experiment.json").then((r) => r.json()).then((x: Experiment) => on && setPast(x.unseen ?? null)).catch(() => {});
    return () => void (on = false);
  }, [framed]);
  const wrap = "mx-auto max-w-[1240px] px-4 sm:px-6";
  const h2 = "m-0 mb-7 text-[clamp(24px,3.4vw,38px)] leading-[1.12]";
  const link = "text-soft no-underline hover:text-ink";
  const facts = (rows: string[][]) => <dl className="m-0">{rows.map(([a, b]) => <div key={a} className="grid gap-x-8 gap-y-1 border-t border-line py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]"><dt className="text-lg font-bold">{a}</dt><dd className="m-0 text-soft">{b}</dd></div>)}</dl>;
  return (
    <>
      <header className={cx(wrap, "flex items-center gap-7 py-4")}>
        <Logo />
        <nav className="ml-auto hidden gap-6 md:flex" aria-label={t("На сторінці", "On this page")}><a className={link} href="#how">{t("Як працює", "How it works")}</a><a className={link} href="#security">{t("Безпека", "Security")}</a><a className={link} href="#fees">{t("Комісії", "Fees")}</a><a className={link} href="#risks">{t("Ризики", "Risks")}</a></nav>
        <Link href="/terminal" className={buttonClass("quiet", "ml-auto no-underline md:ml-0")}>{t("Термінал", "Terminal")}</Link>
      </header>
      <main className="text-lg">
        <section className={cx(wrap, "grid items-center gap-x-10 gap-y-4 pb-14 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:pb-20")}>
          <div>
            <h1 className="m-0 text-[clamp(32px,4.6vw,56px)] leading-[1.08]">{t("200 пар Solana. Один бот, який за ними стежить.", "200 Solana pairs. One bot watching them.")}</h1>
            <p className="mb-7 mt-5 max-w-[52ch] text-xl text-soft">{t("Він оцінює реальний ринок, сам відкриває і закриває угоди та пояснює кожну. Поки що на віртуальні гроші, щоб ви побачили результат до того, як ризикувати.", "It scores the real market, opens and closes trades itself and explains each one. For now with virtual money, so you see the results before risking anything.")}</p>
            <div className="flex flex-wrap gap-3">
            <Link href="/terminal" className={buttonClass("primary", "min-h-13 px-7 text-lg no-underline")}>{view && !view.state.vault ? t("Запустити демо", "Start the demo") : t("Відкрити термінал", "Open the terminal")}</Link>
            <button type="button" onClick={() => setPanel("wallet")} className={buttonClass("quiet", "min-h-13 px-6 text-lg")}><Wallet size={20} className={linked ? "text-gain" : "text-peach"} aria-hidden />{linked ? short(linked.address) : t("Підключити гаманець", "Connect wallet")}</button>
            </div>
            <p className="mb-0 mt-3 text-base text-mute">{t("Гаманець потрібен лише для перегляду балансу. Демо працює і без нього.", "The wallet is only for viewing your balance. The demo works without it.")}</p>
          </div>
          <div>
            <Core className="h-[clamp(300px,42vw,520px)]" />
            <p className="m-0 text-center text-soft">{view && <><b className="text-peach">{view.state.vault ? phaseText(t, view.phase) : t("Чекає на запуск", "Waiting for you to start")}.</b> {t(`Кожна точка це одна з ${view.rows.length} пар.`, `Each dot is one of ${view.rows.length} pairs.`)}</>}</p>
          </div>
        </section>
        {past && <section id="results" className={cx(wrap, "pb-14 lg:pb-20")}>
          <div className="grid gap-x-12 gap-y-6 rounded-xl bg-panel p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <div><h2 className="m-0 text-[clamp(22px,2.6vw,30px)] leading-tight">{t("Перевірка правил на минулих цінах", "The rules tested on past prices")}</h2><p className="mb-0 mt-3 text-soft">{`${day(lang, past.from)} – ${day(lang, past.to)}. `}{t("Розрахунок на реальних цінах із комісіями. Він може бути везінням і нічого не обіцяє.", "Computed on real prices with fees. It may be luck and promises nothing.")}</p><Link href="/results" className="mt-2 inline-flex min-h-11 items-center font-semibold text-violet hover:text-ink">{t("Усі періоди, зі збитковими", "All periods, losing ones too")}</Link></div>
            <dl className="num m-0 grid grid-cols-2 gap-x-8 gap-y-6">{([[t("Бот", "Bot"), past.ret], [t("Тримати SOL", "Holding SOL"), past.hold], [t("Найглибше падіння рахунку", "Deepest fall of the account"), -past.drawdown]] as const).map(([k, v]) => <div key={k}><dt className="text-base leading-tight text-soft">{k}</dt><dd className={cx("display m-0 mt-1 text-[clamp(24px,2.6vw,34px)]", tone(v))}>{signedPct(lang, v)}</dd></div>)}<div><dt className="text-base leading-tight text-soft">{t("Угод із прибутком", "Winning trades")}</dt><dd className="display m-0 mt-1 text-[clamp(24px,2.6vw,34px)]">{Math.round((past.wins / past.trades) * 100)}%</dd></div></dl>
          </div>
        </section>}
        <section id="how" className="bg-violet-deep">
          <div className={cx(wrap, "py-14 lg:py-20")}>
            <h2 className={h2}>{t("Що відбувається кожні 15 хвилин", "What happens every 15 minutes")}</h2>
            <ol className="m-0 grid list-none gap-x-8 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {[[t("Код рахує", "Code computes"), t("Тренд, імпульс, об'єм, волатильність і глибину для кожної пари. Лише за закритими свічками.", "Trend, momentum, volume, volatility and depth for every pair, from closed candles only.")], [t("Правила вибирають", "The rules choose"), t("До восьми найсильніших кандидатів отримують рішення: купити чи чекати, з причиною. На власному сервері рішення може приймати Claude або Grok.", "Up to eight of the strongest candidates get a verdict: buy or wait, with a reason. On your own server Claude or Grok can decide instead.")], [t("Ризик-модуль пропускає або ні", "The risk module decides"), t("Він рахує суму з дозволеного збитку й робить близько 20 перевірок. Не пройшла хоч одна, угоди не буде.", "It sizes the trade from the allowed loss and runs about 20 checks. If one fails, there is no trade.")], [t("Код стежить за виходом", "Code watches the exit"), t("Stop-loss, take-profit і час. Найгіршу позицію закриває, коли новому сигналу бракує місця. Скасувати їх рішення бота не може.", "Stop-loss, take-profit and time. It closes the worst position when a new signal finds no room. No decision of the bot can cancel them.")]].map(([a, b]) => <li key={a} className="border-t-2 border-peach pt-4"><h3 className="m-0 mb-1.5 text-xl font-bold">{a}</h3><p className="m-0 text-[#d5cbe0]">{b}</p></li>)}
            </ol>
          </div>
        </section>
        <section id="security" className={cx(wrap, "py-14 lg:py-20")}>
          <h2 className={h2}>{t("Хто що може зробити із сейфом", "Who can do what with a vault")}</h2>
          <table className="w-full border-collapse text-left">
            <thead><tr className="text-soft">{["", t("Ви", "You"), t("Бот", "Bot"), t("Сервіс", "Service")].map((x) => <th key={x} className="py-2 pr-3 font-medium">{x}</th>)}</tr></thead>
            <tbody>{([[t("Вивести кошти", "Withdraw funds"), 1, 0, 0], [t("Закрити сейф", "Close the vault"), 1, 0, 0], [t("Змінити ліміти", "Change limits"), 1, 0, 0], [t("Обміняти дозволені токени", "Swap allowed tokens"), 1, 1, 0]] as const).map(([name, ...who]) => <tr key={name} className="border-t border-line"><th scope="row" className="py-3 pr-3 font-semibold">{name}</th>{who.map((v, i) => <td key={i} className="py-3 pr-3">{v ? <Check className="text-gain" aria-label={t("так", "yes")} /> : <X className="text-mute" aria-label={t("ні", "no")} />}</td>)}</tr>)}</tbody>
          </table>
          <p className="mb-0 mt-6 max-w-[75ch] text-soft">{t("Так має працювати контракт за проєктом. Він ще не написаний і не пройшов аудит, тому реальних коштів тут внести не можна.", "This is how the contract is designed to work. It is not written or audited yet, so no real funds can be deposited here.")}</p>
        </section>
        <section id="fees" className={cx(wrap, "grid gap-x-16 gap-y-2 pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:pb-20")}>
          <h2 className={h2}>{t("За що ви платитимете", "What you will pay for")}</h2>
          {facts([[t("Мережа Solana", "Solana network"), t("Частки цента за транзакцію. У симуляції кожна угода враховує $0,01.", "A fraction of a cent per transaction. The simulation charges $0.01 per trade.")], [t("Обмін", "Swaps"), t("Комісія пулів і вплив на ціну вже закладені в ціну кожної угоди.", "Pool fees and price impact are already inside each trade's price.")], [t("Вивід", "Withdrawals"), t("Лише комісія мережі. Без штрафів, черг і доплат.", "Network fee only. No penalties, queues or extra charges.")]])}
        </section>
        <section id="risks" className="bg-loss-deep">
          <div className={cx(wrap, "py-14 lg:py-20")}>
            <h2 className={h2}>{t("Ви можете втратити гроші", "You can lose money")}</h2>
            <div className="grid gap-x-12 gap-y-7 md:grid-cols-2">
              {[[t("Бот помиляється", "The bot gets it wrong"), t("Ліміти обмежують розмір угод, але не роблять їх прибутковими. Серія збитків у межах лімітів може забрати значну частину сейфа.", "Limits cap trade size but do not make trades profitable. A losing streak within the limits can take a large part of the vault.")], [t("Stop-loss не гарантує ціну", "Stop-loss does not guarantee a price"), t("За різкого падіння або збою мережі продаж буде пізніше й дешевше.", "In a crash or a network failure the sale comes later and cheaper.")], [t("Минуле не повторюється", "The past does not repeat"), t("Перевірка на історії охоплює кілька днів. Вона показує, як працюють правила, а не скільки ви заробите.", "The backtest covers a few days. It shows how the rules behave, not what you will earn.")], [t("Гаманець бережете ви", "You guard your wallet"), t("Ми ніколи не попросимо seed-фразу чи приватний ключ.", "We will never ask for a seed phrase or private key.")]].map(([a, b]) => <div key={a}><h3 className="m-0 mb-1.5 text-xl font-bold">{a}</h3><p className="m-0 text-[#ecd2d9]">{b}</p></div>)}
            </div>
          </div>
        </section>
      </main>
      <footer className={cx(wrap, "flex flex-wrap items-center justify-between gap-6 py-9")}><Logo /><p className="m-0 text-mute">{t("Не є фінансовою порадою.", "Not financial advice.")}</p><Link href="/terminal" className={buttonClass("primary", "no-underline")}>{t("Відкрити термінал", "Open the terminal")}</Link></footer>
      <Dialogs />
    </>
  );
}
