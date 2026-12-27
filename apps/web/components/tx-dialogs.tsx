"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as engine from "@/lib/demo/engine";
import { plain, tokens, usd } from "@/lib/format";
import { FREE, parseAmount, POSITION, type Sym } from "@/lib/tokens";
import { inFlight, useStore, type Phase } from "./providers";
import { Button, Coin, cx, Tabs } from "./ui";

/** Contains characters that base58 does not allow, so nobody can send real funds to it. */
export const DEMO_VAULT = "DEMO-0000-SAFE-0000";

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useStore();
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      className="w-[min(100%,460px)] rounded-2xl bg-panel text-ink"
    >
      {open && (
        <div className="p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-6">
          <header className="mb-5 flex items-center justify-between gap-4">
            <h2 className="m-0 text-xl font-semibold">{title}</h2>
            <button type="button" onClick={() => ref.current?.close()} aria-label={t("Закрити", "Close")} className="-mr-2 grid size-11 place-items-center rounded-xl text-soft hover:bg-raised hover:text-ink"><X size={20} /></button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

const Rows = ({ rows }: { rows: { label: string; value: ReactNode }[] }) => (
  <dl className="m-0 divide-y divide-line">
    {rows.map((r) => (
      <div key={r.label} className="flex items-baseline justify-between gap-6 py-3">
        <dt className="text-soft">{r.label}</dt>
        <dd className="num m-0 text-right font-medium">{r.value}</dd>
      </div>
    ))}
  </dl>
);

function AmountInput({ sym, text, setText, max, now }: { sym: Sym; text: string; setText: (v: string) => void; max: number; now: number }) {
  const { t, lang } = useStore();
  const units = parseAmount(sym, text);
  const error = text.trim() === "" ? "" : units === null ? t("Введіть суму числом, наприклад 1,5", "Enter a number, such as 1.5") : units > max ? t(`Доступно ${tokens(lang, sym, max)}`, `Available: ${tokens(lang, sym, max)}`) : "";
  return (
    <div>
      <label htmlFor="amount" className="mb-2 block text-soft">{t("Сума", "Amount")}</label>
      <div className={cx("flex items-center gap-3 rounded-xl bg-raised px-4 outline-offset-2 focus-within:outline-2", error ? "outline-2 outline-loss" : "outline-violet")}>
        <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!!error} aria-describedby="amount-hint" className="num min-w-0 flex-1 bg-transparent py-3 text-3xl font-semibold outline-none placeholder:text-mute" />
        <span className="font-medium">{sym}</span>
        <button type="button" onClick={() => setText(plain(sym, max))} className="min-h-9 rounded-lg bg-line px-3 text-[15px]">{t("Макс.", "Max")}</button>
      </div>
      <p id="amount-hint" className={cx("num mb-0 mt-2 min-h-6 text-[15px]", error ? "text-loss" : "text-mute")}>
        {error || (units ? `≈ ${usd(lang, engine.usdOf(sym, units, now))}` : t(`Доступно ${tokens(lang, sym, max)}`, `Available: ${tokens(lang, sym, max)}`))}
      </p>
    </div>
  );
}

function SymPicker({ syms, value, onChange, balance }: { syms: Sym[]; value: Sym; onChange: (s: Sym) => void; balance: (s: Sym) => number }) {
  const { lang, t } = useStore();
  return (
    <div role="group" aria-label={t("Токен", "Token")} className="mb-5 grid grid-cols-2 gap-2">
      {syms.map((sym) => (
        <button key={sym} type="button" aria-pressed={sym === value} onClick={() => onChange(sym)} className={cx("flex min-h-16 items-center gap-3 rounded-xl px-3 text-left transition-colors", sym === value ? "bg-violet-deep outline-2 outline-violet" : "bg-raised hover:bg-line")}>
          <Coin sym={sym} />
          <span className="min-w-0"><span className="block font-medium">{sym}</span><span className="num block truncate text-sm text-soft">{tokens(lang, sym, balance(sym)).replace(` ${sym}`, "")}</span></span>
        </button>
      ))}
    </div>
  );
}

const useFee = () => {
  const { lang, t } = useStore();
  return `${tokens(lang, "SOL", engine.NETWORK_FEE)} ${t("(мережа Solana)", "(Solana network)")}`;
};

function DepositForm() {
  const { t, s, now, lang, request, setPanel } = useStore();
  const [sym, setSym] = useState<Sym>("SOL");
  const [text, setText] = useState("");
  const fee = useFee();
  const max = engine.maxDeposit(s, sym);
  const units = parseAmount(sym, text);
  const ok = units !== null && units <= max;
  const next = () => {
    if (!ok) return;
    const rows = [
      { label: t("Сума", "Amount"), value: tokens(lang, sym, units) },
      { label: t("Ваш сейф", "Your vault"), value: DEMO_VAULT },
      { label: t("Комісія", "Fee"), value: fee },
    ];
    if (!s.vault) rows.push({ label: t("Застава за створення сейфа", "Vault rent deposit"), value: `${tokens(lang, "SOL", engine.VAULT_RENT)} ${t("(повернеться при закритті)", "(returned on closing)")}` });
    request({
      title: t("Перевірте поповнення", "Review your deposit"),
      lines: rows,
      note: t("Це ваш особистий сейф, а не гаманець сервісу. Вивести кошти можна будь-коли вашим підписом, навіть коли бот працює.", "This is your personal vault, not the service's wallet. You can withdraw at any time with your signature, even while the bot is running."),
      cta: t("Перейти до підпису", "Continue to signature"),
      done: t(`${tokens(lang, sym, units)} зараховано в сейф`, `${tokens(lang, sym, units)} credited to your vault`),
      apply: (st, at) => engine.deposit(st, sym, units, at),
      back: () => setPanel("deposit"),
    });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); next(); }}>
      <p className="mt-0 text-soft">{t("З демо-гаманця до вашого сейфа.", "From the demo wallet to your vault.")}</p>
      <SymPicker syms={FREE} value={sym} onChange={(v) => { setSym(v); setText(""); }} balance={(x) => s.wallet[x]} />
      <AmountInput sym={sym} text={text} setText={setText} max={max} now={now} />
      {sym === "SOL" && <p className="text-[15px] text-mute">{t("0,01 SOL залишиться в гаманці на комісії мережі.", "0.01 SOL stays in the wallet for network fees.")}</p>}
      <Button type="submit" disabled={!ok} className="mt-3 w-full">{t("Далі", "Next")}</Button>
    </form>
  );
}

function WithdrawForm() {
  const { t, s, now, lang, request, setPanel } = useStore();
  const held = engine.heldItems(s);
  const [mode, setMode] = useState<"part" | "all">("part");
  const [sym, setSym] = useState<Sym>(held[0]?.sym ?? "USDC");
  const [text, setText] = useState("");
  const [sell, setSell] = useState(true);
  const fee = useFee();
  if (!held.length) return <p className="m-0 text-soft">{t("У сейфі немає коштів для виводу.", "There is nothing in the vault to withdraw.")}</p>;
  const max = s.vault![sym];
  const units = parseAmount(sym, text);
  const ok = mode === "all" || (units !== null && units <= max);
  const positions = engine.heldItems(s, POSITION);
  const back = () => setPanel("withdraw");
  const dest = { label: t("Куди", "To"), value: t("Ваш гаманець", "Your wallet") };
  const title = t("Перевірте вивід", "Review your withdrawal");
  const cta = t("Перейти до підпису", "Continue to signature");
  const note = t("Без штрафів і доплат. Контракт може надіслати кошти лише на гаманець власника сейфа.", "No penalties or extra charges. The contract can only send funds to the vault owner's wallet.");
  const next = () => {
    if (!ok) return;
    if (mode === "part") {
      return request({
        title, cta, note, back,
        lines: [{ label: t("Сума", "Amount"), value: tokens(lang, sym, units!) }, dest, { label: t("Комісія", "Fee"), value: fee }],
        done: t(`${tokens(lang, sym, units!)} надійшло на ваш гаманець`, `${tokens(lang, sym, units!)} arrived in your wallet`),
        apply: (st, at) => engine.withdraw(st, [{ sym, units: units! }], at),
      });
    }
    const sellFirst = sell && positions.length > 0;
    request({
      title, cta, back,
      note: sellFirst ? t("Продаж іде за ринковою ціною, тож підсумкова сума може трохи відрізнятися. Бот зупиниться.", "Positions sell at the market price, so the final amount may differ slightly. The bot will stop.") : `${note} ${t("Бот зупиниться.", "The bot will stop.")}`,
      lines: [
        ...(sellFirst
          ? [{ label: t("Продати в USDC", "Sell to USDC"), value: positions.map((p) => p.sym).join(", ") }, { label: t("Разом", "Total"), value: `≈ ${usd(lang, engine.valuation(s, now).total)}` }]
          : held.map((h) => ({ label: h.sym, value: tokens(lang, h.sym, h.units) }))),
        dest,
        { label: t("Комісія мережі", "Network fee"), value: fee },
        ...(sellFirst ? [{ label: t("Комісія пулу за продаж", "Pool fee on the sale"), value: "≈ 0.1%" }] : []),
      ],
      done: t("Усі кошти надійшли на ваш гаманець", "All funds arrived in your wallet"),
      apply: (st, at) => engine.withdrawAll(st, sellFirst, at),
    });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); next(); }}>
      <div className="mb-5"><Tabs label={t("Скільки вивести", "How much")} value={mode} onChange={setMode} items={[["part", t("Частину", "Part")], ["all", t("Все", "All")]]} /></div>
      {mode === "part" ? (
        <>
          <SymPicker syms={held.map((h) => h.sym)} value={sym} onChange={(v) => { setSym(v); setText(""); }} balance={(x) => s.vault![x]} />
          <AmountInput key={sym} sym={sym} text={text} setText={setText} max={max} now={now} />
        </>
      ) : (
        <>
          <p className="num mt-0 text-3xl font-semibold">≈ {usd(lang, engine.valuation(s, now).total)}</p>
          {positions.length > 0 && (
            <fieldset className="m-0 grid gap-2 border-0 p-0">
              <legend className="mb-2 text-soft">{t("Що зробити з відкритими позиціями?", "What about open positions?")}</legend>
              {([[true, t("Спершу продати", "Sell first"), t("Отримаєте USDC і SOL", "You receive USDC and SOL")], [false, t("Вивести токенами", "Withdraw as tokens"), positions.map((p) => p.sym).join(", ") + t(" залишаться як є", " stay as they are")]] as const).map(([v, name, hint]) => (
                <label key={String(v)} className={cx("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-4 py-2", sell === v ? "bg-violet-deep outline-2 outline-violet" : "bg-raised")}>
                  <input type="radio" name="positions" checked={sell === v} onChange={() => setSell(v)} className="size-4 accent-violet" />
                  <span>{name}<span className="block text-[15px] text-soft">{hint}</span></span>
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}
      <Button type="submit" disabled={!ok} className="mt-4 w-full">{t("Далі", "Next")}</Button>
    </form>
  );
}

const ORDER: Phase[] = ["wallet", "signed", "sent", "confirmed", "finalized"];

function TxView() {
  const { t, tx, toWallet, sign, reject, request, setPanel } = useStore();
  if (!tx) return null;
  const { req, phase, error } = tx;
  if (phase === "review") {
    return (
      <>
        <Rows rows={req.lines} />
        {req.note && <p className="mb-5 mt-3 rounded-xl bg-violet-deep p-4 text-[15px]">{req.note}</p>}
        <div className="flex gap-2">
          {req.back && <Button look="quiet" onClick={req.back}>{t("Назад", "Back")}</Button>}
          <Button className="flex-1" onClick={toWallet}>{req.cta}</Button>
        </div>
      </>
    );
  }
  if (phase === "wallet") {
    return (
      <>
        <p className="mt-0 text-soft">{t("У справжньому застосунку тут відкриється Phantom. Зараз відповідає демо-гаманець.", "In the real app Phantom opens here. For now the demo wallet answers.")}</p>
        <div className="rounded-2xl bg-raised p-4">
          <p className="m-0 mb-1 font-semibold">{t("Демо-гаманець просить підпис", "Demo wallet asks for a signature")}</p>
          <Rows rows={req.lines.slice(0, 3)} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button look="quiet" className="!bg-line" onClick={reject}>{t("Відхилити", "Reject")}</Button>
            <Button onClick={sign}>{t("Підписати", "Sign")}</Button>
          </div>
        </div>
      </>
    );
  }
  if (phase === "rejected" || phase === "failed") {
    return (
      <>
        <div className="mb-5 flex items-start gap-3 rounded-xl bg-loss-deep p-4">
          <X className="mt-0.5 shrink-0 text-loss" size={20} aria-hidden />
          <p className="m-0">{phase === "rejected" ? t("Ви відхилили підпис. Нічого не змінилося, комісію не списано.", "You rejected the signature. Nothing changed and no fee was charged.") : error}</p>
        </div>
        <div className="flex gap-2">
          <Button look="quiet" onClick={() => setPanel(null)}>{t("Закрити", "Close")}</Button>
          <Button className="flex-1" onClick={() => request(req)}>{t("Спробувати ще раз", "Try again")}</Button>
        </div>
      </>
    );
  }
  const at = ORDER.indexOf(phase);
  const steps = [
    [t("Підписано", "Signed"), t("Гаманець підписав транзакцію", "The wallet signed the transaction")],
    [t("Відправлено", "Sent"), t("Транзакція в мережі", "The transaction is on the network")],
    [t("Підтверджено", "Confirmed"), t("Валідатори проголосували", "Validators have voted")],
    [t("Остаточно", "Finalized"), t("Скасувати вже неможливо, баланс оновлено", "It can no longer be reversed; balance updated")],
  ];
  return (
    <>
      <ol className="m-0 mb-5 list-none p-0" aria-live="polite">
        {steps.map(([name, hint], i) => {
          const done = at >= i + 1;
          const current = at === i;
          return (
            <li key={i} className="relative flex gap-4 pb-6 last:pb-0">
              {i < 3 && (
                <span className="absolute left-[17px] top-9 h-[calc(100%-36px)] w-0.5 bg-line">
                  <motion.span className="block w-full bg-gain" initial={{ height: 0 }} animate={{ height: at >= i + 2 ? "100%" : "0%" }} />
                </span>
              )}
              <motion.span animate={{ scale: done ? [1, 1.18, 1] : 1 }} className={cx("relative grid size-9 shrink-0 place-items-center rounded-full transition-colors", done ? "bg-gain text-bg" : current || at === i ? "bg-violet-strong pulse-ring text-violet" : "bg-raised")}>
                <AnimatePresence>{done && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}><Check size={19} strokeWidth={3} aria-hidden /></motion.span>}</AnimatePresence>
              </motion.span>
              <span className={done ? "" : "text-mute"}><span className="block font-medium">{name}</span><span className="block text-[15px] text-soft">{hint}</span></span>
            </li>
          );
        })}
      </ol>
      {phase === "finalized" ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <p className="rounded-xl bg-gain-deep p-4 font-medium">{req.done}</p>
          <Button className="w-full" onClick={() => setPanel(null)}>{t("Готово", "Done")}</Button>
        </motion.div>
      ) : (
        <p className="m-0 text-[15px] text-soft">{t("Баланс зміниться лише після останнього кроку. Вікно можна закрити, транзакція не зупиниться.", "Your balance changes only after the last step. You can close this window; the transaction will continue.")}</p>
      )}
    </>
  );
}

export function TxDialogs() {
  const { t, panel, setPanel, tx } = useStore();
  const title = panel === "deposit" ? t("Поповнити", "Deposit") : panel === "withdraw" ? t("Вивести", "Withdraw") : !tx ? "" : tx.phase === "review" ? tx.req.title : tx.phase === "wallet" ? t("Підпис у гаманці", "Sign in your wallet") : inFlight(tx.phase) ? t("Транзакція в дорозі", "Transaction pending") : tx.phase === "finalized" ? t("Готово", "Done") : t("Не виконано", "Not completed");
  return (
    <Modal open={panel !== null} onClose={() => setPanel(null)} title={title}>
      {panel === "deposit" && <DepositForm />}
      {panel === "withdraw" && <WithdrawForm />}
      {panel === "tx" && <TxView />}
    </Modal>
  );
}
