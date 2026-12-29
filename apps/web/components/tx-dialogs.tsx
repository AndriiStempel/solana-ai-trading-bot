"use client";

import { Check, ExternalLink, Eye, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { dateTime, num, parseAmount, short, usd } from "@/lib/format";
import { equity, type Market } from "@/lib/terminal/engine";
import { impact } from "@/lib/terminal/fills";
import type { Action } from "@/lib/terminal/actions";
import type { View } from "@/lib/client/backend";
import { onWallets, phantomLink, solanaWallets, walletLog } from "@/lib/client/wallet";
import { SOL_MINT } from "@/lib/terminal/world";
import { useStore } from "./providers";
import { Button, buttonClass, cx, Modal, Rows, Tabs } from "./ui";

type Sym = "USDC" | "SOL";
type Draft = { title: string; rows: { label: string; value: ReactNode }[]; note: string; action: Action; done: string };
type Step = "form" | "review" | 0 | 1 | 2 | "done" | "failed";

export const solPrice = (view: View) => view.rows.find((r) => r.mint === SOL_MINT)?.price ?? 0;
/** The market as the page knows it. Depth stays on the server, so impact is the estimate from liquidity. */
export const viewMarket = (view: View): Market => {
  const rows = new Map(view.rows.map((r) => [r.mint, r]));
  return { now: view.now, solPrice: solPrice(view), regime: rows.get(SOL_MINT)?.f?.regime ?? null, quote: (m) => { const r = rows.get(m); return r ? { ...r, features: r.f, impact: (side, usd) => impact(null, side, usd, r.liq) } : null; } };
};
export const vaultValue = (view: View) => equity(view.state, viewMarket(view));

function Amount({ sym, setSym, balance, text, setText, view }: { sym: Sym; setSym: (s: Sym) => void; balance: Record<Sym, number>; text: string; setText: (v: string) => void; view: View }) {
  const { t, lang } = useStore();
  const n = parseAmount(text);
  const max = balance[sym];
  const left = t(`Доступно ${num(lang, max, 6)} ${sym}`, `Available: ${num(lang, max, 6)} ${sym}`, `Доступно ${num(lang, max, 6)} ${sym}`);
  const error = !text.trim() ? "" : n === null ? t("Введіть суму числом, наприклад 1,5", "Enter a number, such as 1.5", "Введите сумму числом, например 1,5") : n > max ? left : "";
  return (
    <>
      <div role="group" aria-label={t("Токен", "Token", "Токен")} className="mb-4 grid grid-cols-2 gap-2">
        {(["USDC", "SOL"] as const).map((s) => <button key={s} type="button" aria-pressed={s === sym} onClick={() => (setSym(s), setText(""))} className={cx("num min-h-14 rounded-md border px-4 text-left leading-tight", s === sym ? "border-violet bg-violet-deep" : "border-line hover:bg-raised")}><b>{s}</b><span className="block text-soft">{num(lang, balance[s], 4)}</span></button>)}
      </div>
      <label htmlFor="amount" className="mb-1 block text-soft">{t("Сума", "Amount", "Сумма")}</label>
      <div className={cx("flex items-center gap-3 rounded-md border bg-raised px-4", error ? "border-loss" : "border-line focus-within:border-violet")}>
        <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!!error} aria-describedby="amount-hint" className="num min-w-0 flex-1 bg-transparent py-3 text-3xl font-semibold outline-none placeholder:text-mute" />
        <span className="font-semibold">{sym}</span>
        <button type="button" onClick={() => setText(String(Math.floor(max * 1e6) / 1e6))} className="min-h-10 rounded-md bg-line px-3">{t("Усе", "Max", "Всё")}</button>
      </div>
      <p id="amount-hint" className={cx("num mb-0 mt-1.5 min-h-6", error ? "text-loss" : "text-mute")}>{error || (n && sym === "SOL" ? `≈ ${usd(lang, n * solPrice(view))}` : left)}</p>
    </>
  );
}

function MoneyFlow({ kind, view }: { kind: "deposit" | "withdraw"; view: View }) {
  const { t, lang, act, setPanel } = useStore();
  const { state } = view;
  const [sym, setSym] = useState<Sym>("USDC");
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"part" | "all">("part");
  const [sell, setSell] = useState(true);
  const [step, setStep] = useState<Step>("form");
  const [draft, setDraft] = useState<Draft | null>(null);
  const n = parseAmount(text);
  const balance = kind === "deposit" ? state.wallet : (state.vault ?? { USDC: 0, SOL: 0 });
  const all = kind === "withdraw" && mode === "all";
  const ok = all || (n !== null && n <= balance[sym]);

  /* Prices tick while the steps run. The ref keeps those renders from restarting the timer. */
  const finish = useRef(async () => {});
  finish.current = async () => setStep((await act(draft!.action)) ? "done" : "failed");
  useEffect(() => {
    if (typeof step !== "number") return;
    const timer = setTimeout(() => (step < 2 ? setStep((step + 1) as Step) : void finish.current()), 650);
    return () => clearTimeout(timer);
  }, [step]);

  const review = () => {
    if (!ok) return;
    const fee = { label: t("Комісія мережі", "Network fee", "Комиссия сети"), value: t("0 у симуляції", "0 in the simulation", "0 в симуляции") };
    if (kind === "deposit") {
      setDraft({ title: t("Перевірте поповнення", "Review your deposit", "Проверьте пополнение"), rows: [{ label: t("Сума", "Amount", "Сумма"), value: `${num(lang, n!, 6)} ${sym}` }, { label: t("Куди", "To", "Куда"), value: t("Ваш віртуальний сейф", "Your virtual vault", "Ваш виртуальный сейф") }, fee], note: t("Вивести кошти можна будь-коли, навіть коли бот працює.", "You can withdraw at any time, even while the bot is running.", "Вывести средства можно в любой момент, даже когда бот работает."), action: { type: "deposit", sym, amount: n! }, done: t("Кошти в сейфі.", "The funds are in the vault.", "Средства в сейфе.") });
    } else if (all) {
      const open = state.positions.length > 0;
      setDraft({ title: t("Перевірте вивід", "Review your withdrawal", "Проверьте вывод"), rows: [{ label: t("Разом", "Total", "Итого"), value: `≈ ${usd(lang, vaultValue(view))}` }, ...(open ? [{ label: t("Позиції", "Positions", "Позиции"), value: sell ? t("продати в USDC", "sell to USDC", "продать в USDC") : t("вивести токенами", "withdraw as tokens", "вывести токенами") }] : []), { label: t("Куди", "To", "Куда"), value: t("Ваш віртуальний гаманець", "Your virtual wallet", "Ваш виртуальный кошелёк") }, fee], note: `${open && sell ? t("Продаж іде за ринковою ціною, тож сума може трохи змінитися. ", "Positions sell at the market price, so the total may shift slightly. ", "Продажа идёт по рыночной цене, поэтому сумма может немного измениться. ") : ""}${t("Бот зупиниться. Штрафів і доплат немає.", "The bot will stop. There are no penalties or extra charges.", "Бот остановится. Штрафов и доплат нет.")}`, action: { type: "withdrawAll", sellFirst: sell }, done: t("Усе повернулося на гаманець.", "Everything is back in the wallet.", "Всё вернулось на кошелёк.") });
    } else {
      setDraft({ title: t("Перевірте вивід", "Review your withdrawal", "Проверьте вывод"), rows: [{ label: t("Сума", "Amount", "Сумма"), value: `${num(lang, n!, 6)} ${sym}` }, { label: t("Куди", "To", "Куда"), value: t("Ваш віртуальний гаманець", "Your virtual wallet", "Ваш виртуальный кошелёк") }, fee], note: t("Без штрафів і доплат. Бот не може затримати вивід.", "No penalties or extra charges. The bot cannot hold up a withdrawal.", "Без штрафов и доплат. Бот не может задержать вывод."), action: { type: "withdraw", sym, amount: n! }, done: t("Кошти на гаманці.", "The funds are in the wallet.", "Средства на кошельке.") });
    }
    setStep("review");
  };

  if (step === "form") {
    return (
      <form onSubmit={(e) => (e.preventDefault(), review())}>
        <p className="mb-4 mt-0 text-soft">{t("Гроші віртуальні. Справжній гаманець для цього не потрібен.", "The money is virtual. No real wallet is needed for this.", "Деньги виртуальные. Настоящий кошелёк для этого не нужен.")}</p>
        {kind === "withdraw" && <Tabs className="mb-4 border-b border-line" label={t("Скільки вивести", "How much", "Сколько вывести")} value={mode} onChange={setMode} items={[["part", t("Частину", "Part", "Часть")], ["all", t("Усе", "All", "Всё")]]} />}
        {all ? (
          <>
            <p className="num mt-0 text-3xl font-semibold">≈ {usd(lang, vaultValue(view))}</p>
            {state.positions.length > 0 && (
              <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-2 text-soft">{t(`Відкритих позицій: ${state.positions.length}. Що з ними зробити?`, `Open positions: ${state.positions.length}. What should happen to them?`, `Открытых позиций: ${state.positions.length}. Что с ними сделать?`)}</legend>
                {([[true, t("Спершу продати в USDC", "Sell to USDC first", "Сначала продать в USDC")], [false, t("Вивести токенами", "Withdraw as tokens", "Вывести токенами")]] as const).map(([v, name]) => <label key={name} className={cx("flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4", sell === v ? "border-violet bg-violet-deep" : "border-line")}><input type="radio" name="positions" checked={sell === v} onChange={() => setSell(v)} className="size-4 accent-violet" />{name}</label>)}
              </fieldset>
            )}
          </>
        ) : <Amount sym={sym} setSym={setSym} balance={balance} text={text} setText={setText} view={view} />}
        <Button type="submit" disabled={!ok} className="mt-4 w-full">{t("Далі", "Next", "Далее")}</Button>
      </form>
    );
  }
  const d = draft!;
  if (step === "review") {
    return (
      <>
        <h3 className="m-0 mb-1 text-lg">{d.title}</h3>
        <Rows rows={d.rows} />
        <p className="text-soft">{d.note}</p>
        <div className="mt-4 grid grid-cols-2 gap-3"><Button look="quiet" onClick={() => setStep("form")}>{t("Назад", "Back", "Назад")}</Button><Button onClick={() => setStep(0)}>{t("Підписати", "Sign", "Подписать")}</Button></div>
        <p className="mb-0 text-sm text-mute">{t("Це симуляція підпису. Справжній гаманець запиту не отримає.", "This signature is simulated. Your real wallet receives no request.", "Это симуляция подписи. Настоящий кошелёк запроса не получит.")}</p>
      </>
    );
  }
  if (step === "failed") return <><p className="mt-0">{t("Транзакцію скасовано: баланс змінився, поки ви підтверджували. Кошти залишилися на місці.", "The transaction was cancelled because the balance changed while you were confirming. Your funds did not move.", "Транзакция отменена: баланс изменился, пока вы подтверждали. Средства остались на месте.")}</p><Button className="w-full" onClick={() => setStep("form")}>{t("Спробувати ще раз", "Try again", "Попробовать ещё раз")}</Button></>;
  const at = step === "done" ? 3 : (step as number);
  return (
    <div aria-live="polite">
      <ol className="m-0 grid list-none gap-1 p-0">
        {[t("Підписано", "Signed", "Подписано"), t("Надіслано", "Sent", "Отправлено"), t("Підтверджено", "Confirmed", "Подтверждено")].map((name, i) => <li key={name} className={cx("flex min-h-10 items-center gap-3", i > at ? "text-mute" : "text-ink")}><span className={cx("grid size-7 place-items-center rounded-full", i < at ? "bg-gain text-bg" : i === at ? "skeleton !rounded-full !bg-violet" : "bg-raised")}>{i < at && <Check size={17} aria-hidden />}</span>{name}</li>)}
      </ol>
      {step === "done" && <><p className="text-lg font-semibold">{d.done}</p><Button className="w-full" onClick={() => setPanel(null)}>{t("Готово", "Done", "Готово")}</Button></>}
    </div>
  );
}

/** What this site has asked the wallet for. Signatures are asked for only by the test vault, on devnet. */
function WalletLog() {
  const { t, lang } = useStore();
  const log = walletLog();
  if (!log.length) return null;
  const what = { connect: t("запит адреси", "address request", "запрос адреса"), reconnect: t("повторне підключення без вікна", "reconnect without a window", "повторное подключение без окна"), disconnect: t("відключення", "disconnect", "отключение"), sign: t("підпис у тестовій мережі", "signature on the test network", "подпись в тестовой сети") };
  return (
    <details className="mt-4 border-t border-line pt-2">
      <summary className="flex min-h-10 items-center font-semibold text-soft">{t(`Журнал запитів до гаманця: ${log.length}`, `Wallet request log: ${log.length}`, `Журнал запросов к кошельку: ${log.length}`)}</summary>
      <ul className="num thin-bar m-0 max-h-48 list-none divide-y divide-line overflow-y-auto p-0 text-[15px]">{log.map((x, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span><span className="text-mute">{dateTime(lang, x.t)}</span> {x.wallet}: {what[x.kind]}</span><span className={x.ok ? "text-gain" : "text-loss"}>{x.ok ? t("дозволено", "allowed", "разрешено") : t("відхилено", "declined", "отклонено")}</span></li>)}</ul>
      <p className="mb-0 text-sm text-mute">{t("Журнал зберігається лише у вашому браузері. Підпис сайт просить лише для тестової мережі.", "The log stays in your browser. The site asks for signatures on the test network only.", "Журнал хранится только в вашем браузере. Подпись сайт просит только для тестовой сети.")}</p>
    </details>
  );
}

/** What connecting does and does not do, said before the button. */
function Promises() {
  const { t } = useStore();
  return (
    <ul className="m-0 mb-5 grid list-none gap-3 p-0">
      {([[Eye, "text-gain", t("Сайт побачить адресу й публічний баланс", "The site will see your address and public balance", "Сайт увидит адрес и публичный баланс"), t("Щоб показати їх поруч із віртуальним рахунком.", "To show them next to the virtual account.", "Чтобы показать их рядом с виртуальным счётом.")],
        [Lock, "text-peach", t("Витратити ваші кошти сайт не може", "The site cannot spend your funds", "Потратить ваши средства сайт не может"), t("Бот торгує лише віртуальними грошима. Підпис потрібен тільки для тестового сейфа в devnet.", "The bot trades virtual money only. A signature is needed only for the test vault on devnet.", "Бот торгует только виртуальными деньгами. Подпись нужна только для тестового сейфа в devnet.")],
        [ShieldCheck, "text-violet", t("Seed-фразу не вводьте ніде", "Never type your seed phrase anywhere", "Никуда не вводите seed-фразу"), t("Ми ніколи не просимо ні її, ні приватний ключ.", "We never ask for it or for a private key.", "Мы никогда не просим ни её, ни приватный ключ.")]] as const).map(([Icon, color, name, note]) => <li key={name} className="flex gap-3"><Icon size={22} className={cx("mt-0.5 shrink-0", color)} aria-hidden /><span><b className="block leading-snug">{name}</b><span className="text-[15px] text-soft">{note}</span></span></li>)}
    </ul>
  );
}

function WalletBody() {
  const { t, lang, linked, link, unlink, refreshBalance, framed, setPanel, say } = useStore();
  const [, again] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState("");
  useEffect(() => onWallets(() => again((n) => n + 1)), []);
  if (framed) return <p className="m-0">{t("У цьому демо Phantom не відкриється: сторінка працює всередині Claude, а гаманець бачить лише сайти з власною адресою. На розміщеному сайті ця кнопка відкриє Phantom.", "Phantom cannot open in this demo: the page runs inside Claude, and a wallet only sees sites with their own address. On the hosted site this button opens Phantom.", "В этом демо Phantom не откроется: страница работает внутри Claude, а кошелёк видит только сайты с собственным адресом. На размещённом сайте эта кнопка откроет Phantom.")}</p>;
  if (linked) {
    const { balance, address, failed } = linked;
    return (
      <>
        <Rows rows={[{ label: linked.wallet.name, value: <span title={address}>{short(address)}</span> }, { label: "SOL", value: balance ? num(lang, balance.SOL, 6) : failed ? "–" : "…" }, { label: "USDC", value: balance ? num(lang, balance.USDC, 2) : failed ? "–" : "…" }]} />
        {failed && <p className="text-warn">{t("Мережа Solana не відповіла, баланс невідомий. Для стабільної роботи задайте свій SOLANA_RPC_URL.", "The Solana network did not answer, so the balance is unknown. Set your own SOLANA_RPC_URL for reliable access.", "Сеть Solana не ответила, баланс неизвестен. Для стабильной работы задайте свой SOLANA_RPC_URL.")}</p>}
        <p className="text-soft">{t("Справжній баланс у mainnet, лише перегляд. Бот до цих коштів не має доступу, а сайт не просить нічого підписувати в mainnet.", "The real mainnet balance, view only. The bot cannot reach these funds and the site asks you to sign nothing on mainnet.", "Настоящий баланс в mainnet, только просмотр. У бота нет доступа к этим средствам, а сайт не просит ничего подписывать в mainnet.")}</p>
        <a className="flex min-h-10 items-center gap-2 text-violet" href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer">{t("Відкрити в Solscan", "Open in Solscan", "Открыть в Solscan")}<ExternalLink size={16} aria-hidden /></a>
        <div className="mt-3 grid grid-cols-2 gap-3"><Button look="quiet" onClick={refreshBalance}>{t("Оновити баланс", "Refresh balance", "Обновить баланс")}</Button><Button look="danger" onClick={unlink}>{t("Відключити", "Disconnect", "Отключить")}</Button></div>
        <Button className="mt-3 w-full" onClick={() => setPanel(null)}>{t("Готово", "Done", "Готово")}</Button>
        <WalletLog />
      </>
    );
  }
  const found = solanaWallets();
  return (
    <>
      <Promises />
      {found.map((w) => <button key={w.name} type="button" disabled={!!busy} onClick={() => { setBusy(w.name); setError(false); link(w).then(() => say("gain", t(`${w.name} підключено`, `${w.name} connected`, `${w.name} подключён`))).catch(() => setError(true)).finally(() => setBusy("")); }} className="mb-2 flex min-h-14 w-full items-center gap-3 rounded-md bg-violet-strong px-4 text-lg font-semibold text-white hover:bg-[#7a5cea] disabled:opacity-70"><img src={w.icon} alt="" width="28" height="28" className="rounded" />{busy === w.name ? t("Підтвердьте в гаманці…", "Confirm in the wallet…", "Подтвердите в кошельке…") : t(`Підключити ${w.name}`, `Connect ${w.name}`, `Подключить ${w.name}`)}</button>)}
      {!found.length && <><p className="text-soft"><span className="sm:hidden">{t("Phantom відкриє цей сайт у себе, і підключення займе один дотик.", "Phantom will open this site inside its app, where connecting takes one tap.", "Phantom откроет этот сайт у себя, и подключение займёт одно касание.")}</span><span className="hidden sm:inline">{t("Гаманця в цьому браузері не знайдено. Встановіть Phantom і оновіть сторінку.", "No wallet was found in this browser. Install Phantom and refresh the page.", "Кошелёк в этом браузере не найден. Установите Phantom и обновите страницу.")}</span></p><a className={buttonClass("primary", "w-full no-underline sm:hidden")} href={phantomLink()}>{t("Відкрити в Phantom", "Open in Phantom", "Открыть в Phantom")}</a><a className={buttonClass("primary", "w-full no-underline max-sm:hidden")} href="https://phantom.com/download" target="_blank" rel="noreferrer">{t("Встановити Phantom", "Install Phantom", "Установить Phantom")}</a></>}
      {error && <p className="mb-0 text-loss">{t("Підключення скасовано в гаманці. Можна спробувати ще раз, нічого не сталося.", "The connection was cancelled in the wallet. Nothing happened; you can try again.", "Подключение отменено в кошельке. Можно попробовать ещё раз, ничего не произошло.")}</p>}
      <WalletLog />
    </>
  );
}

export function Dialogs() {
  const { panel: open, setPanel, view, t } = useStore();
  const panel = open === "start" ? null : open;
  const title = { deposit: t("Поповнити сейф", "Fund the vault", "Пополнить сейф"), withdraw: t("Вивести кошти", "Withdraw funds", "Вывести средства"), wallet: t("Гаманець Solana", "Solana wallet", "Кошелёк Solana") }[panel ?? "wallet"];
  return <Modal open={!!panel} onClose={() => setPanel(null)} title={title}>{panel === "wallet" ? <WalletBody /> : panel && view && <MoneyFlow kind={panel} view={view} />}</Modal>;
}
