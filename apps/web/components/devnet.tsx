"use client";

import { Check, ExternalLink, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { dateTime, num, parseAmount, short } from "@/lib/format";
import type * as Devnet from "@/lib/vault/devnet";
import log from "@/public/devnet.json";
import { useStore } from "./providers";
import { Button, cx, Page, Rows, Skeleton } from "./ui";

/* The library that builds transactions is large, so it loads only on this page. */
const lib = () => import("@/lib/vault/devnet");
const link = (what: "tx" | "address", id: string) => `https://explorer.solana.com/${what}/${id}?cluster=devnet`;
const Out = ({ what, id, children }: { what: "tx" | "address"; id: string; children: React.ReactNode }) => <a href={link(what, id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1">{children}<ExternalLink size={14} aria-hidden /></a>;

type Work = { phase: Devnet.Phase; sig?: string; problem?: Devnet.Problem };

function Vault() {
  const { t, lang, linked, setPanel } = useStore();
  const address = linked?.address;
  const [has, setHas] = useState<Devnet.Holdings | null>(null);
  const [down, setDown] = useState(false);
  const [text, setText] = useState("");
  const [work, setWork] = useState<Work | null>(null);
  const [able, setAble] = useState(true);

  const read = useCallback(async () => {
    if (!address) return;
    try {
      setHas(await (await lib()).holdings(address));
      setDown(false);
    } catch {
      setDown(true);
    }
  }, [address]);
  useEffect(() => {
    setHas(null);
    setWork(null);
    void read();
    const timer = setInterval(() => document.visibilityState === "visible" && void read(), 20_000);
    return () => clearInterval(timer);
  }, [read]);
  useEffect(() => {
    if (linked) void lib().then((l) => setAble(l.canSign(linked.wallet)));
  }, [linked]);

  if (!linked) return (
    <div>
      <p className="mt-0 max-w-[60ch] text-lg text-soft">{t("Підключіть гаманець, щоб відкрити тестовий сейф. Кожну дію ви підписуєте самі, seed-фраза ніколи не потрібна.", "Connect a wallet to open a test vault. You sign every action yourself, and a seed phrase is never needed.", "Подключите кошелёк, чтобы открыть тестовый сейф. Каждое действие вы подписываете сами, seed-фраза никогда не нужна.")}</p>
      <Button onClick={() => setPanel("wallet")}>{t("Підключити гаманець", "Connect wallet", "Подключить кошелёк")}</Button>
    </div>
  );
  if (!has) return down ? <p className="text-soft">{t("Тестова мережа зараз не відповідає. Спробую ще раз за 20 секунд.", "The test network is not answering. Trying again in 20 seconds.", "Тестовая сеть сейчас не отвечает. Попробую снова через 20 секунд.")}</p> : <Skeleton className="h-52" />;

  const sum = parseAmount(text);
  const inside = Number(has.sol) / 1e9;
  const busy = !!work && !work.problem && work.phase !== "finalized";
  const free = Math.max(0, has.wallet - 0.01);
  const start = async (plan: (l: typeof Devnet) => Devnet.Plan) => {
    let now: Work = { phase: "check" };
    const show = (w: Work) => setWork((now = w));
    show(now);
    const l = await lib();
    try {
      await l.run(linked.wallet, linked.address, plan(l), (phase, sig) => show({ phase, sig }));
      setText("");
    } catch (e) {
      show({ ...now, problem: e instanceof l.DevnetError ? e.problem : "network" });
    }
    await read();
  };
  const phases: [Devnet.Phase, string][] = [["check", t("Перевірка", "Check", "Проверка")], ["sign", t("Підпис", "Signature", "Подпись")], ["sent", t("Відправлено", "Sent", "Отправлено")], ["confirmed", t("Підтверджено", "Confirmed", "Подтверждено")], ["finalized", t("Остаточно", "Final", "Окончательно")]];
  const at = work ? phases.findIndex(([p]) => p === work.phase) : -1;
  const problems: Record<Devnet.Problem, string> = {
    network: t("Тестова мережа не відповіла. Нічого не підписано.", "The test network did not answer. Nothing was signed.", "Тестовая сеть не ответила. Ничего не подписано."),
    refused: t("Підпис скасовано в гаманці. Нічого не відправлено.", "The signature was cancelled in the wallet. Nothing was sent.", "Подпись отменена в кошельке. Ничего не отправлено."),
    rejected: t("Мережа відхилила транзакцію. Перевірте, чи вистачає тестових SOL.", "The network rejected the transaction. Check that you have enough test SOL.", "Сеть отклонила транзакцию. Проверьте, хватает ли тестовых SOL."),
    changed: t("Транзакція не збігається з описом, тому її зупинено.", "The transaction does not match its description, so it was stopped.", "Транзакция не совпадает с описанием, поэтому она остановлена."),
    lost: t("Мережа не взяла транзакцію вчасно. Кошти на місці, спробуйте ще раз.", "The network did not take the transaction in time. The money is where it was, try again.", "Сеть не взяла транзакцию вовремя. Средства на месте, попробуйте ещё раз."),
  };
  return (
    <div>
      <Rows rows={[
        { label: t("У сейфі", "In the vault", "В сейфе"), value: <b data-testid="devnet-vault">{num(lang, inside, 4)} SOL{has.dollars > 0n && ` + ${num(lang, Number(has.dollars) / 1e6)} ${t("тестових доларів", "test dollars", "тестовых долларов")}`}</b> },
        { label: t("У гаманці", "In the wallet", "В кошельке"), value: `${num(lang, has.wallet, 4)} SOL` },
        { label: t("Адреса сейфа", "Vault address", "Адрес сейфа"), value: <Out what="address" id={has.address}>{short(has.address)}</Out> },
      ]} />
      {!able && <p className="text-peach">{t("Цей гаманець не вміє підписувати для devnet. Спробуйте Phantom.", "This wallet cannot sign for devnet. Try Phantom.", "Этот кошелёк не умеет подписывать для devnet. Попробуйте Phantom.")}</p>}
      {has.wallet < 0.02 && <p className="max-w-[60ch] text-soft">{t("Для початку потрібні тестові SOL, вони безкоштовні:", "You need some test SOL first, they are free:", "Для начала нужны тестовые SOL, они бесплатные:")} <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a></p>}
      <label className="mt-4 block"><span className="text-soft">{t("Сума в SOL", "Amount in SOL", "Сумма в SOL")}</span>
        <input id="devnet-sum" inputMode="decimal" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="0.1" className="num mt-1 block h-12 w-full max-w-xs rounded-md bg-raised px-3 text-lg" /></label>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button disabled={busy || !able || !sum || sum > free} onClick={() => void start((l) => l.planDeposit(linked.address, sum!, has.open))}>{t("Поповнити", "Fund", "Пополнить")}</Button>
        <Button look="quiet" disabled={busy || !able || !sum || sum > inside} onClick={() => void start((l) => l.planWithdraw(linked.address, sum!, has))}>{t("Вивести суму", "Withdraw this", "Вывести сумму")}</Button>
        <Button look="quiet" disabled={busy || !able || (!has.open && !has.sol && !has.dollars)} onClick={() => void start((l) => l.planWithdraw(linked.address, null, has))}>{t("Вивести все", "Withdraw all", "Вывести всё")}</Button>
      </div>
      {work && (
        <div role="status" className="mt-5">
          <ol className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0">{phases.map(([p, name], i) => <li key={p} className={cx("flex items-center gap-1.5", i < at || work.phase === "finalized" ? "text-gain" : i === at ? (work.problem ? "text-loss" : "font-semibold") : "text-mute")}>{(i < at || work.phase === "finalized") && <Check size={16} aria-hidden />}{name}</li>)}</ol>
          {work.problem && <p className="mb-0 text-loss">{problems[work.problem]}</p>}
          {work.sig && <p className="mb-0"><Out what="tx" id={work.sig}>{t("Транзакція в оглядачі", "Transaction in the explorer", "Транзакция в обозревателе")}</Out></p>}
        </div>
      )}
      <p className="mb-0 mt-5 max-w-[60ch] text-[15px] text-mute">{t("У Phantom увімкніть Settings, Developer Settings, Testnet Mode і виберіть Solana Devnet, щоб бачити тестові SOL.", "In Phantom turn on Settings, Developer Settings, Testnet Mode and choose Solana Devnet to see test SOL.", "В Phantom включите Settings, Developer Settings, Testnet Mode и выберите Solana Devnet, чтобы видеть тестовые SOL.")}</p>
    </div>
  );
}

/** The vault program on the test network: a visitor's own test vault, and what the network itself answered to thefts. */
export function DevnetPage() {
  const { t, lang, framed } = useStore();
  const names: Record<string, string> = {
    create_vault: t("Відкрито сейф", "Vault opened", "Открыт сейф"),
    deposit: t("Власник поповнив сейф на 0,2 SOL", "The owner put in 0.2 SOL", "Владелец пополнил сейф на 0,2 SOL"),
    set_limits: t("Власник задав ліміти", "The owner set the limits", "Владелец задал лимиты"),
    start_bot: t("Власник дав боту дозвіл на годину", "The owner let the bot trade for an hour", "Владелец дал боту разрешение на час"),
    sell: t("Бот продав 0,15 SOL за ціною оракула Pyth", "The bot sold 0.15 SOL at the Pyth oracle's price", "Бот продал 0,15 SOL по цене оракула Pyth"),
    buy: t("Бот купив 0,05 SOL", "The bot bought 0.05 SOL", "Бот купил 0,05 SOL"),
    stop_bot: t("Власник зупинив бота", "The owner stopped the bot", "Владелец остановил бота"),
    withdraw: t("Власник вивів усе", "The owner withdrew everything", "Владелец вывел всё"),
    close_vault: t("Сейф закрито", "Vault closed", "Сейф закрыт"),
    trade_over_limit: t("Бот намагався купити понад ліміт", "The bot tried to buy over the limit", "Бот пытался купить сверх лимита"),
    bad_price: t("Бот намагався продати на 5% нижче ціни", "The bot tried to sell 5% under the price", "Бот пытался продать на 5% ниже цены"),
    stranger_trades: t("Чужий ключ намагався торгувати", "A stranger's key tried to trade", "Чужой ключ пытался торговать"),
    stranger_withdraws: t("Чужий гаманець намагався вивести кошти", "A stranger's wallet tried to withdraw", "Чужой кошелёк пытался вывести средства"),
    bot_withdraws: t("Бот намагався вивести кошти собі", "The bot tried to withdraw to itself", "Бот пытался вывести средства себе"),
    trade_after_stop: t("Бот намагався торгувати після зупинки", "The bot tried to trade after being stopped", "Бот пытался торговать после остановки"),
  };
  const steps = log.steps as { step: string; sig?: string; refused?: string }[];
  return (
    <Page title={t("Тестовий сейф", "Test vault", "Тестовый сейф")}>
      <p className="mt-0 max-w-[75ch] text-lg text-soft">{t("Контракт сейфа працює в devnet, тестовій мережі Solana. Тестові SOL нічого не варті. Зі справжніми грошима цей контракт не запущено.", "The vault contract runs on devnet, Solana's test network. Test SOL is worth nothing. The contract is not running with real money.", "Контракт сейфа работает в devnet, тестовой сети Solana. Тестовые SOL ничего не стоят. С настоящими деньгами этот контракт не запущен.")}</p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="rounded-xl bg-panel p-4 sm:p-6"><h2 className="m-0 mb-3 text-lg">{t("Ваш сейф у devnet", "Your vault on devnet", "Ваш сейф в devnet")}</h2>{framed ? <p className="text-soft">{t("Гаманець працює лише на самому сайті.", "A wallet works only on the site itself.", "Кошелёк работает только на самом сайте.")}</p> : <Vault />}</section>
        <section className="rounded-xl bg-panel p-4 sm:p-6">
          <h2 className="m-0 text-lg">{t("Що перевірено в мережі", "What was tried on the network", "Что проверено в сети")}</h2>
          <p className="mb-3 mt-1 text-soft">{dateTime(lang, log.t)}, {t("програма", "program", "программа")} <Out what="address" id={log.program}>{short(log.program)}</Out></p>
          <ul className="m-0 list-none divide-y divide-line p-0">{steps.map((s) => <li key={s.step} className="flex items-baseline justify-between gap-4 py-2"><span>{names[s.step]}</span>{s.sig ? <Out what="tx" id={s.sig}>{t("виконано", "done", "выполнено")}</Out> : <span className="inline-flex shrink-0 items-center gap-1 text-peach"><ShieldCheck size={15} aria-hidden />{t("відмовлено", "refused", "отказано")}</span>}</li>)}</ul>
          <p className="mb-0 mt-3 text-[15px] text-mute">{t("Обмін у devnet виконує наша тестова біржа, бо Jupiter там не працює. Відмови мережа дала під час пробного запуску, без запису в ланцюжок. Незалежного аудиту контракту ще не було.", "On devnet trades go through our own test exchange, because Jupiter does not run there. The refusals come from trial runs on the network, not written to the chain. The contract has had no independent audit yet.", "В devnet обмен выполняет наша тестовая биржа, потому что Jupiter там не работает. Отказы сеть дала при пробном запуске, без записи в цепочку. Независимого аудита контракта ещё не было.")}</p>
        </section>
      </div>
    </Page>
  );
}
