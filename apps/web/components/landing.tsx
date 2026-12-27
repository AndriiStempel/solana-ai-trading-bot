"use client";

import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "./providers";
import { DemoBanner, Logo } from "./shell";
import { buttonClass, cx } from "./ui";

type Case = { who: string; what: string; ok: boolean; why: string; token: string; path: [number, number][] };
const VAULT: [number, number] = [320, 214];
const WALLET: [number, number] = [98, 150];
const POOL: [number, number] = [542, 150];
const STRANGER: [number, number] = [320, 436];

function VaultScene({ item }: { item: Case }) {
  const { t } = useStore();
  const still = useReducedMotion();
  const x = useMotionValue(item.path[0][0]);
  const y = useMotionValue(item.path[0][1]);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    setEnded(false);
    const xs = item.path.map((p) => p[0]);
    const ys = item.path.map((p) => p[1]);
    if (still) {
      x.set(xs[xs.length - 1]);
      y.set(ys[ys.length - 1]);
      return setEnded(true);
    }
    const opt = { duration: 0.75 * (xs.length - 1), ease: "easeInOut" as const, delay: 0.25 };
    const a = animate(x, xs, opt);
    const b = animate(y, ys, { ...opt, onComplete: () => setEnded(true) });
    return () => { a.stop(); b.stop(); };
  }, [item, still, x, y]);
  const spokes = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
  const label = "fill-ink text-[26px] font-medium sm:text-[17px]";
  const denied = ended && !item.ok;
  return (
    <svg viewBox="0 0 640 490" className="block h-auto w-full" role="img" aria-label={t("Схема: гаманець, сейф, обмін Jupiter і чужа адреса", "Diagram: wallet, vault, Jupiter exchange and a stranger's address")}>
      <g stroke="#4b3b91" strokeWidth="14" strokeLinecap="round">
        <path d="M150 164H215" /><path d="M425 164H490" />
        <path d="M320 338V384" strokeDasharray="2 24" />
      </g>
      <g>
        <rect x="34" y="92" width="128" height="116" rx="20" fill="#322765" />
        <path d="M34 128h128" stroke="#4b3b91" strokeWidth="10" /><rect x="116" y="148" width="46" height="32" rx="10" fill="#6a4be0" /><circle cx="134" cy="164" r="5" fill="#f3f1f9" />
        <text x="98" y="240" textAnchor="middle" className={label}>{t("Ваш гаманець", "Your wallet")}</text>
      </g>
      <g>
        <circle cx="542" cy="150" r="60" fill="#322765" />
        <path d="M512 138h52l-12-13M572 162h-52l12 13" fill="none" stroke="#f3f1f9" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <text x="542" y="240" textAnchor="middle" className={label}>{t("Обмін Jupiter", "Jupiter swap")}</text>
      </g>
      <g>
        <rect x="236" y="400" width="168" height="66" rx="18" fill="none" stroke="#5c5478" strokeWidth="3" strokeDasharray="9 9" />
        <text x="320" y="440" textAnchor="middle" className="fill-soft text-[25px] sm:text-[17px]">{t("Чужа адреса", "Someone else")}</text>
      </g>
      <g>
        <path d="M218 322h44v24h-44zM378 322h44v24h-44z" fill="#1a1338" />
        <circle cx="320" cy="214" r="130" fill="#4b36a3" /><path d="M320 84a130 130 0 0 1 0 260 112 130 0 0 0 0-260" fill="#3a2985" />
        <circle cx="320" cy="214" r="108" fill="#6a4be0" /><circle cx="320" cy="214" r="108" fill="none" stroke="#9b83ff" strokeWidth="3" strokeDasharray="170 510" strokeDashoffset="-330" />
        {spokes.map((a) => <circle key={a} cx={(320 + Math.cos(a) * 92).toFixed(1)} cy={(214 + Math.sin(a) * 92).toFixed(1)} r="6" fill="#3a2985" />)}
        <circle cx="320" cy="214" r="72" fill="#3a2985" />
        <g transform="translate(320 214)">
          <motion.g key={item.what} initial={{ rotate: 0 }} animate={{ rotate: item.ok ? 90 : [0, 12, -8, 0] }} transition={{ duration: item.ok ? 0.9 : 0.5, delay: item.ok ? 0 : 0.9 }}>
            <path d="M0-58V58M-58 0H58" stroke="#c9bcff" strokeWidth="13" strokeLinecap="round" />
            {[[0, -58], [0, 58], [-58, 0], [58, 0]].map(([cx, cy]) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="13" fill="#f3f1f9" />)}
          </motion.g>
        </g>
        <circle cx="320" cy="214" r="25" fill="#c9bcff" /><circle cx="320" cy="214" r="11" fill="#3a2985" />
        <text x="320" y="62" textAnchor="middle" className={label}>{t("Ваш особистий сейф", "Your personal vault")}</text>
      </g>
      {denied && (
        <motion.g initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}>
          <circle cx="320" cy="366" r="21" fill="#f4687c" /><path d="m312 358 16 16m0-16-16 16" stroke="#0e0c14" strokeWidth="5" strokeLinecap="round" />
        </motion.g>
      )}
      <motion.g style={{ x, y }}>
        <circle r="24" fill={item.ok ? "#35c48d" : "#e6a83c"} /><circle r="18" fill="none" stroke="#0e0c14" strokeOpacity=".35" strokeWidth="2" />
        <text textAnchor="middle" y="5" className="fill-bg text-[13px] font-bold">{item.token}</text>
      </motion.g>
    </svg>
  );
}

export function Landing() {
  const { t } = useStore();
  const cases: Case[] = [
    { who: t("Ви", "You"), what: t("виводите 2 SOL", "withdraw 2 SOL"), ok: true, token: "SOL", path: [VAULT, WALLET], why: t("Є підпис власника, отримувач його гаманець.", "The owner signed, and the owner's wallet receives.") },
    { who: t("Бот", "The bot"), what: t("обмінює USDC на JUP", "swaps USDC for JUP"), ok: true, token: "JUP", path: [VAULT, POOL, VAULT], why: t("Угода в межах лімітів, токен повертається в той самий сейф.", "The trade is within limits, and the token returns to the same vault.") },
    { who: t("Бот", "The bot"), what: t("надсилає кошти на іншу адресу", "sends funds elsewhere"), ok: false, token: "USD", path: [VAULT, [320, 330], [320, 290]], why: t("Ключ бота не має такої команди. Він може лише обмінювати.", "The bot key has no such command. It can only swap.") },
    { who: t("Сервіс", "The service"), what: t("забирає ваші кошти", "takes your funds"), ok: false, token: "USD", path: [VAULT, [320, 330], [320, 290]], why: t("Адміністратор не має функцій доступу до сейфів.", "The administrator has no function that reaches vaults.") },
  ];
  const [pick, setPick] = useState(0);
  const [shown, setShown] = useState(cases[0]);
  const choose = (i: number) => { setPick(i); setShown(cases[i]); };
  const link = "text-soft no-underline hover:text-ink";
  const h2 = "m-0 mb-8 text-[clamp(30px,4.4vw,46px)] font-semibold leading-[1.08]";
  const wrap = "mx-auto max-w-[1240px] px-4 sm:px-6";

  return (
    <>
      <DemoBanner />
      <header className={cx(wrap, "flex h-18 items-center gap-7 py-4")}>
        <Logo />
        <nav className="ml-auto hidden gap-6 md:flex" aria-label={t("На сторінці", "On this page")}>
          <a className={link} href="#how">{t("Як працює", "How it works")}</a><a className={link} href="#security">{t("Безпека", "Security")}</a><a className={link} href="#fees">{t("Комісії", "Fees")}</a><a className={link} href="#risks">{t("Ризики", "Risks")}</a>
        </nav>
        <Link href="/account" className={buttonClass("quiet", "ml-auto no-underline md:ml-0")}>{t("Увійти в демо", "Open demo")}</Link>
      </header>
      <main>
        <section className="overflow-hidden bg-violet-deep">
          <div className={cx(wrap, "grid items-center gap-x-12 gap-y-6 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:py-14")}>
            <div>
              <h1 className="m-0 text-[clamp(36px,5.4vw,60px)] font-semibold leading-[1.04]">{t("Бот торгує. Вивести кошти можете тільки ви.", "The bot trades. Only you can withdraw.")}</h1>
              <p className="mb-7 mt-5 max-w-[54ch] text-lg text-[#cfc7ea]">{t("Гроші лежать у вашому сейфі на Solana, а не в нас. AI пропонує угоди, контракт пропускає лише ті, що вкладаються у ваші ліміти.", "Your money sits in your own vault on Solana, not with us. The AI proposes trades and the contract lets through only those within your limits.")}</p>
              <Link href="/account" className={buttonClass("primary", "min-h-13 px-7 text-lg no-underline")}>{t("Спробувати демо", "Try the demo")}</Link>
              <p className="mb-0 mt-4 text-[15px] text-[#cfc7ea]">{t("Зараз працює лише демо. Контракт ще не розгорнуто, аудиту не було.", "Only the demo works today. The contract is not deployed and has not been audited.")}</p>
            </div>
            <div>
              <VaultScene item={shown} />
              <p className="mb-3 mt-1 text-[15px] text-[#cfc7ea]">{t("Перевірте, що дозволить контракт:", "See what the contract allows:")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {cases.map((c, i) => (
                  <button key={i} type="button" aria-pressed={pick === i} onClick={() => choose(i)} className={cx("min-h-12 rounded-xl px-4 py-2 text-left text-[15px] leading-snug transition-colors", pick === i ? "bg-ink text-bg" : "bg-[#322765] hover:bg-[#3d3079]")}><b className="font-semibold">{c.who}</b> {c.what}</button>
                ))}
              </div>
              <p className="mb-0 mt-3 flex min-h-12 items-start gap-2.5" aria-live="polite">
                {cases[pick].ok ? <Check className="mt-0.5 shrink-0 text-gain" size={21} aria-hidden /> : <X className="mt-0.5 shrink-0 text-loss" size={21} aria-hidden />}
                <span><b className="font-semibold">{cases[pick].ok ? t("Дозволено.", "Allowed.") : t("Відхилено.", "Rejected.")}</b> {cases[pick].why}</span>
              </p>
            </div>
          </div>
        </section>

        <section id="how" className={cx(wrap, "py-16 lg:py-24")}>
          <h2 className={h2}>{t("Від поповнення до угоди", "From deposit to trade")}</h2>
          <ol className="m-0 grid list-none gap-x-8 gap-y-9 p-0 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [t("Поповнюєте сейф", "You fund the vault"), t("SOL або USDC з вашого гаманця переходять в окремий сейф, прив'язаний лише до нього.", "SOL or USDC moves from your wallet to a separate vault tied to that wallet alone.")],
              [t("Ставите ліміти", "You set limits"), t("Сума угоди, сума за день, токени, slippage і термін, після якого бот втрачає дозвіл.", "Trade size, daily total, tokens, slippage and the date the bot loses its permission.")],
              [t("AI пропонує, код перевіряє", "AI proposes, code checks"), t("Кожна пропозиція проходить ризик-модуль, а потім контракт. Будь-яка помилка означає, що угоди не буде.", "Each proposal passes the risk module, then the contract. Any error means no trade.")],
              [t("Виводите, коли хочете", "You withdraw at will"), t("Один ваш підпис, і кошти на гаманці. Працює, навіть якщо сайт чи бот вимкнені.", "One signature and the funds are in your wallet, even if the site or the bot is down.")],
            ].map(([a, b], i) => (
              <li key={i} className="border-t-2 border-violet pt-4"><h3 className="m-0 mb-2 text-xl font-semibold">{a}</h3><p className="m-0 text-soft">{b}</p></li>
            ))}
          </ol>
        </section>

        <section id="security" className="bg-panel">
          <div className={cx(wrap, "py-16 lg:py-24")}>
            <h2 className={h2}>{t("Хто що може зробити із сейфом", "Who can do what with a vault")}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead><tr className="text-soft">{["", t("Ви", "You"), t("Бот", "Bot"), t("Сервіс", "Service")].map((x, i) => <th key={i} className="py-3 pr-4 font-medium">{x}</th>)}</tr></thead>
                <tbody>
                  {([[t("Вивести кошти", "Withdraw funds"), 1, 0, 0], [t("Закрити сейф", "Close the vault"), 1, 0, 0], [t("Змінити ліміти", "Change limits"), 1, 0, 0], [t("Запустити чи зупинити бота", "Start or stop the bot"), 1, 0, 0], [t("Обміняти дозволені токени", "Swap allowed tokens"), 1, 1, 0]] as const).map(([name, ...who]) => (
                    <tr key={name} className="border-t border-line"><th scope="row" className="py-4 pr-4 font-medium">{name}</th>{who.map((v, i) => <td key={i} className="py-4 pr-4">{v ? <Check className="text-gain" aria-label={t("так", "yes")} /> : <X className="text-mute" aria-label={t("ні", "no")} />}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-10 grid gap-x-12 gap-y-6 md:grid-cols-2">
              <p className="m-0 text-soft">{t("Перед кожною угодою бота контракт сам перевіряє програму та токен за білим списком, розмір угоди, денний ліміт, slippage, ціну за оракулом Pyth і термін дозволу.", "Before each bot trade the contract itself checks the program and token against an allowlist, trade size, daily limit, slippage, the Pyth oracle price and the permission date.")}</p>
              <p className="m-0 text-soft">{t("Оновити код контракту зможуть лише кілька підписантів разом і лише після оголошеної затримки. За цей час ви встигнете вивести кошти, якщо зміни вам не подобаються.", "The contract code can be updated only by several signers together, after an announced delay. That leaves time to withdraw if you dislike the change.")}</p>
            </div>
            <p className="mb-0 mt-8 rounded-xl bg-violet-deep p-5">{t("Так має працювати контракт за проєктом. Він ще в розробці, і до незалежного аудиту реальні кошти сюди вносити не можна.", "This is how the contract is designed to work. It is still in development, and no real funds can be deposited before an independent audit.")}</p>
          </div>
        </section>

        <section id="fees" className={cx(wrap, "grid gap-x-16 gap-y-6 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:py-24")}>
          <h2 className={cx(h2, "!mb-0")}>{t("За що ви платите", "What you pay for")}</h2>
          <dl className="m-0">
            {[
              [t("Комісія мережі Solana", "Solana network fee"), t("Від 0,000005 SOL за підпис, плюс пріоритетна комісія в години навантаження. Іде валідаторам.", "From 0.000005 SOL per signature, plus a priority fee at busy times. It goes to validators.")],
              [t("Обмін через Jupiter", "Swaps through Jupiter"), t("Комісія пулів і slippage вже закладені в ціну угоди. Їх видно в історії як частину результату.", "Pool fees and slippage are part of the trade price. History shows them inside the result.")],
              [t("Застава за сейф", "Vault rent deposit"), t("Мережа бере невелику заставу в SOL за зберігання даних. Вона повертається, коли ви закриваєте сейф.", "The network holds a small SOL deposit for data storage. You get it back when you close the vault.")],
              [t("Вивід", "Withdrawals"), t("Лише комісія мережі. Штрафів, черг і доплат немає.", "Network fee only. No penalties, queues or extra charges.")],
              [t("Комісія сервісу", "Service fee"), t("У демо її немає. Якщо вона з'явиться, точна ставка буде тут і на екрані підпису.", "None in the demo. If one is introduced, the exact rate will be here and on the signing screen.")],
            ].map(([a, b]) => <div key={a} className="grid gap-x-8 gap-y-1 border-t border-line py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]"><dt className="font-semibold">{a}</dt><dd className="m-0 text-soft">{b}</dd></div>)}
          </dl>
        </section>

        <section id="risks" className="bg-loss-deep">
          <div className={cx(wrap, "py-16 lg:py-24")}>
            <h2 className={h2}>{t("Ви можете втратити гроші", "You can lose money")}</h2>
            <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
              {[
                [t("Бот помиляється", "The bot gets it wrong"), t("Ліміти обмежують розмір угод, але не роблять їх прибутковими. Серія невдалих угод у межах лімітів може забрати значну частину сейфа.", "Limits cap the size of trades; they do not make them profitable. A losing streak within the limits can take a large part of the vault.")],
                [t("Stop-loss не гарантує ціну", "Stop-loss does not guarantee a price"), t("Його виконує бот. За різкого падіння, перевантаженої мережі чи вимкненого бота продаж буде пізніше й дешевше або не відбудеться.", "The bot executes it. In a crash, on a congested network or with the bot off, the sale comes later and cheaper, or not at all.")],
                [t("Код може мати вразливості", "Code can have vulnerabilities"), t("Аудит зменшує цей ризик, але не прибирає його. Це стосується нашого контракту, Jupiter, Pyth і самих токенів.", "An audit lowers this risk but does not remove it. That covers our contract, Jupiter, Pyth and the tokens themselves.")],
                [t("Гаманець бережете ви", "You guard your wallet"), t("Хто має вашу seed-фразу, той має ваш сейф. Ми ніколи її не попросимо й не зможемо відновити доступ.", "Whoever has your seed phrase has your vault. We will never ask for it and cannot restore access.")],
              ].map(([a, b]) => <div key={a}><h3 className="m-0 mb-2 text-xl font-semibold">{a}</h3><p className="m-0 text-[#e6cfd6]">{b}</p></div>)}
            </div>
            <p className="mb-0 mt-10 max-w-[68ch] text-lg">{t("Доходу ніхто не гарантує. Вносьте лише те, що готові втратити.", "Nobody guarantees a return. Deposit only what you can afford to lose.")}</p>
          </div>
        </section>
      </main>
      <footer className={cx(wrap, "flex flex-wrap items-center justify-between gap-6 py-10")}>
        <Logo />
        <p className="m-0 text-[15px] text-mute">{t("Не є фінансовою порадою.", "Not financial advice.")}</p>
        <Link href="/account" className={buttonClass("primary", "no-underline")}>{t("Спробувати демо", "Try the demo")}</Link>
      </footer>
    </>
  );
}
