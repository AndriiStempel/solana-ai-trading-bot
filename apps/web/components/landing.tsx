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
        <nav className="ml-auto hidden gap-6 md:flex" aria-label={t("На сторінці", "On this page", "На странице")}><a className={link} href="#how">{t("Як працює", "How it works", "Как работает")}</a><a className={link} href="#security">{t("Безпека", "Security", "Безопасность")}</a><a className={link} href="#fees">{t("Комісії", "Fees", "Комиссии")}</a><a className={link} href="#risks">{t("Ризики", "Good to know", "Полезно знать")}</a></nav>
        <Link href="/terminal" className={buttonClass("quiet", "ml-auto no-underline md:ml-0")}>{t("Термінал", "Terminal", "Терминал")}</Link>
      </header>
      <main className="text-lg">
        <section className={cx(wrap, "grid items-center gap-x-10 gap-y-4 pb-14 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:pb-20")}>
          <div>
            <h1 className="m-0 text-[clamp(32px,4.6vw,56px)] leading-[1.08]">{t("200 пар Solana. Один бот, який за ними стежить.", "200 Solana pairs. One bot watching them.", "200 пар Solana. Один бот, который за ними следит.")}</h1>
            <p className="mb-7 mt-5 max-w-[52ch] text-xl text-soft">{t("Він оцінює реальний ринок, сам відкриває і закриває угоди та пояснює кожну. Поки що на віртуальні гроші, щоб ви побачили результат до того, як ризикувати.", "It scores the real market, opens and closes trades itself and explains each one. For now with virtual money, so you can see how it works first.", "Он оценивает реальный рынок, сам открывает и закрывает сделки и объясняет каждую. Пока на виртуальные деньги, чтобы вы сначала увидели, как он работает.")}</p>
            <div className="flex flex-wrap gap-3">
            <Link href="/terminal" className={buttonClass("primary", "min-h-13 px-7 text-lg no-underline")}>{view && !view.state.vault ? t("Запустити демо", "Start the demo", "Запустить демо") : t("Відкрити термінал", "Open the terminal", "Открыть терминал")}</Link>
            <button type="button" onClick={() => setPanel("wallet")} className={buttonClass("quiet", "min-h-13 px-6 text-lg")}><Wallet size={20} className={linked ? "text-gain" : "text-peach"} aria-hidden />{linked ? short(linked.address) : t("Підключити гаманець", "Connect wallet", "Подключить кошелёк")}</button>
            </div>
            <p className="mb-0 mt-3 text-base text-mute">{t("Гаманець потрібен лише для перегляду балансу. Демо працює і без нього.", "The wallet is only for viewing your balance. The demo works without it.", "Кошелёк нужен только для просмотра баланса. Демо работает и без него.")}</p>
          </div>
          <div>
            <Core className="h-[clamp(300px,42vw,520px)]" />
            <p className="m-0 text-center text-soft">{view && <><b className="text-peach">{view.state.vault ? phaseText(t, view.phase) : t("Чекає на запуск", "Waiting for you to start", "Ждёт запуска")}.</b> {t(`Кожна точка це одна з ${view.rows.length} пар.`, `Each dot is one of ${view.rows.length} pairs.`, `Каждая точка это одна из ${view.rows.length} пар.`)}</>}</p>
          </div>
        </section>
        {past && <section id="results" className={cx(wrap, "pb-14 lg:pb-20")}>
          <div className="grid gap-x-12 gap-y-6 rounded-xl bg-panel p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <div><h2 className="m-0 text-[clamp(22px,2.6vw,30px)] leading-tight">{t("Перевірка правил на минулих цінах", "The rules tested on past prices", "Проверка правил на прошлых ценах")}</h2><p className="mb-0 mt-3 text-soft">{`${day(lang, past.from)} – ${day(lang, past.to)}. `}{t("Розрахунок на реальних цінах із комісіями. Він може бути везінням і нічого не обіцяє.", "A simulation on real prices, fees included. Past results do not guarantee profit.", "Симуляция на реальных ценах с комиссиями. Прошлый результат не гарантирует прибыли.")}</p><Link href="/results" className="mt-2 inline-flex min-h-11 items-center font-semibold text-violet hover:text-ink">{t("Усі періоди, зі збитковими", "See every period", "Посмотреть все периоды")}</Link></div>
            <dl className="num m-0 grid grid-cols-2 gap-x-8 gap-y-6">{([[t("Бот", "Bot", "Бот"), past.ret], [t("Тримати SOL", "Holding SOL", "Держать SOL"), past.hold], [t("Найглибше падіння рахунку", "Largest drawdown", "Наибольшая просадка"), -past.drawdown]] as const).map(([k, v]) => <div key={k}><dt className="text-base leading-tight text-soft">{k}</dt><dd className={cx("display m-0 mt-1 text-[clamp(24px,2.6vw,34px)]", tone(v))}>{signedPct(lang, v)}</dd></div>)}<div><dt className="text-base leading-tight text-soft">{t("Угод із прибутком", "Winning trades", "Сделок в плюс")}</dt><dd className="display m-0 mt-1 text-[clamp(24px,2.6vw,34px)]">{Math.round((past.wins / past.trades) * 100)}%</dd></div></dl>
          </div>
        </section>}
        <section id="how" className="bg-violet-deep">
          <div className={cx(wrap, "py-14 lg:py-20")}>
            <h2 className={h2}>{t("Що відбувається кожні 15 хвилин", "What happens every 15 minutes", "Что происходит каждые 15 минут")}</h2>
            <ol className="m-0 grid list-none gap-x-8 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {[[t("Код рахує", "Code computes", "Код считает"), t("Тренд, імпульс, об'єм, волатильність і глибину для кожної пари. Лише за закритими свічками.", "Trend, momentum, volume, volatility and depth for every pair, from closed candles only.", "Тренд, импульс, объём, волатильность и глубину для каждой пары. Только по закрытым свечам.")], [t("Правила вибирають", "The rules choose", "Правила выбирают"), t("До восьми найсильніших кандидатів отримують рішення: купити чи чекати, з причиною. На власному сервері рішення може приймати Claude або Grok.", "Up to eight of the strongest candidates get a verdict: buy or wait, with a reason. On your own server Claude or Grok can decide instead.", "До восьми сильнейших кандидатов получают решение: купить или ждать, с причиной. На собственном сервере решение может принимать Claude или Grok.")], [t("Ризик-модуль пропускає або ні", "The risk module decides", "Риск-модуль пропускает или нет"), t("Він рахує суму з дозволеного збитку й робить близько 20 перевірок. Не пройшла хоч одна, угоди не буде.", "It sizes the trade from the allowed risk and runs about 20 checks. If one fails, there is no trade.", "Он считает сумму по допустимому риску и делает около 20 проверок. Не прошла хотя бы одна, сделки не будет.")], [t("Код стежить за виходом", "Code watches the exit", "Код следит за выходом"), t("Stop-loss, take-profit і час. Найгіршу позицію закриває, коли новому сигналу бракує місця. Скасувати їх рішення бота не може.", "Stop-loss, take-profit and time. It closes the weakest position when a new signal finds no room. No decision of the bot can cancel them.", "Stop-loss, take-profit и время. Самую слабую позицию закрывает, когда новому сигналу не хватает места. Отменить их решение бота не может.")]].map(([a, b]) => <li key={a} className="border-t-2 border-peach pt-4"><h3 className="m-0 mb-1.5 text-xl font-bold">{a}</h3><p className="m-0 text-[#d5cbe0]">{b}</p></li>)}
            </ol>
          </div>
        </section>
        <section id="security" className={cx(wrap, "py-14 lg:py-20")}>
          <h2 className={h2}>{t("Хто що може зробити із сейфом", "Who can do what with a vault", "Кто что может сделать с сейфом")}</h2>
          <table className="w-full border-collapse text-left">
            <thead><tr className="text-soft">{["", t("Ви", "You", "Вы"), t("Бот", "Bot", "Бот"), t("Сервіс", "Service", "Сервис")].map((x) => <th key={x} className="py-2 pr-3 font-medium">{x}</th>)}</tr></thead>
            <tbody>{([[t("Вивести кошти", "Withdraw funds", "Вывести средства"), 1, 0, 0], [t("Закрити сейф", "Close the vault", "Закрыть сейф"), 1, 0, 0], [t("Змінити ліміти", "Change limits", "Изменить лимиты"), 1, 0, 0], [t("Обміняти дозволені токени", "Swap allowed tokens", "Обменять разрешённые токены"), 1, 1, 0]] as const).map(([name, ...who]) => <tr key={name} className="border-t border-line"><th scope="row" className="py-3 pr-3 font-semibold">{name}</th>{who.map((v, i) => <td key={i} className="py-3 pr-3">{v ? <Check className="text-gain" aria-label={t("так", "yes", "да")} /> : <X className="text-mute" aria-label={t("ні", "no", "нет")} />}</td>)}</tr>)}</tbody>
          </table>
          <p className="mb-0 mt-6 max-w-[75ch] text-soft">{t("Так має працювати контракт за проєктом. Він ще не написаний і не пройшов аудит, тому реальних коштів тут внести не можна.", "This is how the contract is designed to work. It is not written or audited yet, so no real funds can be deposited here.", "Так должен работать контракт по проекту. Он ещё не написан и не прошёл аудит, поэтому реальные средства внести сюда нельзя.")}</p>
        </section>
        <section id="fees" className={cx(wrap, "grid gap-x-16 gap-y-2 pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:pb-20")}>
          <h2 className={h2}>{t("За що ви платитимете", "What you will pay for", "За что вы будете платить")}</h2>
          {facts([[t("Мережа Solana", "Solana network", "Сеть Solana"), t("Частки цента за транзакцію. У симуляції кожна угода враховує $0,01.", "A fraction of a cent per transaction. The simulation charges $0.01 per trade.", "Доли цента за транзакцию. В симуляции каждая сделка учитывает $0,01.")], [t("Обмін", "Swaps", "Обмен"), t("Комісія пулів і вплив на ціну вже закладені в ціну кожної угоди.", "Pool fees and price impact are already inside each trade's price.", "Комиссия пулов и влияние на цену уже заложены в цену каждой сделки.")], [t("Вивід", "Withdrawals", "Вывод"), t("Лише комісія мережі. Без штрафів, черг і доплат.", "Network fee only. No penalties, queues or extra charges.", "Только комиссия сети. Без штрафов, очередей и доплат.")]])}
        </section>
        <section id="risks" className="bg-loss-deep">
          <div className={cx(wrap, "py-14 lg:py-20")}>
            <h2 className={h2}>{t("Ви можете втратити гроші", "Good to know", "Полезно знать")}</h2>
            <div className="grid gap-x-12 gap-y-7 md:grid-cols-2">
              {[[t("Бот помиляється", "The bot does not know the future", "Бот не знает будущего"), t("Ліміти обмежують розмір угод, але не роблять їх прибутковими. Серія збитків у межах лімітів може забрати значну частину сейфа.", "Limits cap the size of trades. They do not guarantee profit: the account can grow or shrink.", "Лимиты ограничивают размер сделок. Прибыль они не гарантируют: счёт может и расти, и уменьшаться.")], [t("Stop-loss не гарантує ціну", "Stop-loss does not guarantee a price", "Stop-loss не гарантирует цену"), t("За різкого падіння або збою мережі продаж буде пізніше й дешевше.", "In a sharp move or a network failure the sale can come later and at a lower price.", "При резком движении или сбое сети продажа может пройти позже и по более низкой цене.")], [t("Минуле не повторюється", "Past results do not guarantee profit", "Прошлый результат не гарантирует прибыли"), t("Перевірка на історії охоплює кілька днів. Вона показує, як працюють правила, а не скільки ви заробите.", "The test on past months shows how the rules behave, not what you will earn.", "Проверка на прошлых месяцах показывает, как работают правила, а не сколько вы заработаете.")], [t("Гаманець бережете ви", "You guard your wallet", "Кошелёк бережёте вы"), t("Ми ніколи не попросимо seed-фразу чи приватний ключ.", "We will never ask for a seed phrase or private key.", "Мы никогда не попросим seed-фразу или приватный ключ.")]].map(([a, b]) => <div key={a}><h3 className="m-0 mb-1.5 text-xl font-bold">{a}</h3><p className="m-0 text-[#ecd2d9]">{b}</p></div>)}
            </div>
          </div>
        </section>
      </main>
      <footer className={cx(wrap, "flex flex-wrap items-center justify-between gap-6 py-9")}><Logo /><p className="m-0 text-mute">{t("Не є фінансовою порадою.", "Not financial advice.", "Не является финансовой рекомендацией.")}</p><Link href="/terminal" className={buttonClass("primary", "no-underline")}>{t("Відкрити термінал", "Open the terminal", "Открыть терминал")}</Link></footer>
      <Dialogs />
    </>
  );
}
