"use client";

import { Play } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrowserBackend, START_RANGE } from "@/lib/client/market";
import { num, parseAmount, usd } from "@/lib/format";
import { useStore } from "./providers";
import { Button, cx, Modal } from "./ui";

const PRESETS = [500, 1_000, 5_000, 10_000];
type Unit = "USD" | "SOL";

function StartBody({ backend }: { backend: BrowserBackend }) {
  const { t, lang, view, say, setPanel } = useStore();
  const path = usePathname();
  const router = useRouter();
  const [unit, setUnit] = useState<Unit>("USD");
  const [text, setText] = useState("1000");
  /** Pressed before the first prices came: the bot starts as soon as they do. */
  const [waiting, setWaiting] = useState(false);
  const sol = backend.solPrice();
  const amount = parseAmount(text);
  /* An amount in SOL is worth what SOL costs at this moment. */
  const dollars = amount === null ? null : unit === "USD" ? amount : sol && Math.floor(amount * sol * 100) / 100;
  const ok = dollars !== null && dollars >= START_RANGE[0] && dollars <= START_RANGE[1];
  /** SOL chosen, but its price is not here yet. */
  const pending = unit === "SOL" && amount !== null && !sol;
  const { style, positionPct, takePct, stopPct } = view!.state.limits;
  const money = (n: number) => usd(lang, n, Number.isInteger(n) ? 0 : 2);
  const change = (v: string) => (setText(v), setWaiting(false));
  const switchTo = (to: Unit) => {
    if (to === unit) return;
    if (amount !== null && sol) change(String(to === "SOL" ? Number((amount / sol).toFixed(3)) : Math.round(amount * sol)));
    else change("");
    setUnit(to);
  };
  const start = () => {
    if (pending || (ok && !backend.priced())) return setWaiting(true);
    if (!ok) return setWaiting(false);
    try {
      backend.begin(dollars);
    } catch {
      return setWaiting(true);
    }
    setPanel(null);
    say("plain", t(`Термінал запущено, баланс ${money(dollars)}.`, `Terminal launched with a balance of ${money(dollars)}.`, `Терминал запущен, баланс ${money(dollars)}.`));
    if (path !== "/terminal") router.push("/terminal");
  };
  const go = useRef(start);
  go.current = start;
  /* Every view brings the latest prices, so this is the moment to try again. */
  useEffect(() => {
    if (waiting) go.current();
  }, [waiting, view]);
  const range = t(`Від ${money(START_RANGE[0])} до ${money(START_RANGE[1])}`, `From ${money(START_RANGE[0])} to ${money(START_RANGE[1])}`, `От ${money(START_RANGE[0])} до ${money(START_RANGE[1])}`);
  return (
    <form onSubmit={(e) => (e.preventDefault(), start())}>
      <div className={cx("flex items-center gap-3 rounded-lg border bg-raised px-4", text.trim() && !ok && !pending ? "border-loss" : "border-line focus-within:border-violet")}>
        {unit === "USD" && <span aria-hidden className="display text-3xl text-mute">$</span>}
        <input value={text} onChange={(e) => change(e.target.value)} inputMode="decimal" autoComplete="off" placeholder="0" aria-label={t("Стартовий баланс", "Starting balance", "Стартовый баланс")} aria-invalid={!ok && !pending} aria-describedby="start-hint" className="num display w-full min-w-0 flex-1 bg-transparent py-4 text-3xl outline-none placeholder:text-mute" />
        <div role="group" aria-label={t("Валюта", "Currency", "Валюта")} className="flex shrink-0 rounded-md bg-panel p-1">
          {(["USD", "SOL"] as const).map((u) => <button key={u} type="button" aria-pressed={u === unit} onClick={() => switchTo(u)} className={cx("min-h-10 rounded px-3 font-semibold", u === unit ? "bg-violet-strong text-white" : "text-soft hover:text-ink")}>{u}</button>)}
        </div>
      </div>
      <p id="start-hint" className={cx("num mb-0 mt-2 min-h-6 text-[15px]", !text.trim() || ok || pending ? "text-mute" : "text-loss")}>{pending ? t("Отримую ціну SOL…", "Getting the SOL price…", "Получаю цену SOL…") : ok && unit === "SOL" ? `≈ ${usd(lang, dollars)} · 1 SOL = ${usd(lang, sol!)}` : ok && sol ? `≈ ${num(lang, dollars / sol, 3)} SOL` : range}</p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {PRESETS.map((n) => { const on = unit === "USD" && amount === n; return <button key={n} type="button" aria-pressed={on} onClick={() => (setUnit("USD"), change(String(n)))} className={cx("num min-h-12 rounded-md border font-semibold", on ? "border-violet bg-violet-deep text-ink" : "border-line text-soft hover:text-ink")}>{n < 1_000 ? `$${n}` : `$${n / 1_000}k`}</button>; })}
      </div>
      {style === "scan" && (
        <dl className="num m-0 mt-5 grid grid-cols-3 gap-2 border-y border-line py-3 text-center">
          {[[t("На угоду", "Per trade", "На сделку"), `${num(lang, positionPct)}%`, ""], ["Take-profit", `+${num(lang, takePct)}%`, "text-gain"], ["Stop-loss", `−${num(lang, stopPct)}%`, "text-loss"]].map(([k, v, c]) => <div key={k}><dt className="text-sm text-mute">{k}</dt><dd className={cx("m-0 text-lg font-semibold", c)}>{v}</dd></div>)}
        </dl>
      )}
      <Button type="submit" className="mt-5 min-h-13 w-full text-lg" disabled={(!ok && !pending) || waiting}><Play size={18} aria-hidden />{waiting ? t("Отримую поточні ціни…", "Getting current prices…", "Получаю текущие цены…") : t("Запустити термінал", "Launch Terminal", "Запустить терминал")}</Button>
      <p className="mb-0 mt-3 text-center text-[15px] text-mute">{t("Можливі і прибуток, і збиток. Розмір угоди, TP і SL змінюються в", "Both profit and loss are possible. Position size, TP and SL are in", "Возможны и прибыль, и убыток. Размер сделки, TP и SL меняются в")} <Link href="/settings" onClick={() => setPanel(null)} className="text-violet">{t("налаштуваннях", "Settings", "настройках")}</Link>.</p>
    </form>
  );
}

/** Greets a visitor without an account. Closing it leaves everything open to look at, with the bot off. */
export function StartWindow() {
  const { t, view, backend, panel, setPanel } = useStore();
  const path = usePathname();
  const offered = useRef<unknown>(null);
  const empty = backend instanceof BrowserBackend && !!view && !view.state.vault;
  /* Settings can be looked at first: the window would cover the very numbers it speaks of. */
  const wanted = path === "/terminal" || path === "/overview";
  useEffect(() => {
    if (!empty) return void (offered.current = null);
    if (!wanted) return void (offered.current = null);
    if (offered.current === backend) return;
    offered.current = backend;
    setPanel("start");
  }, [empty, wanted, backend, setPanel]);
  return <Modal open={panel === "start" && empty} onClose={() => setPanel(null)} title={t("Введіть стартовий баланс (USD / SOL)", "Enter your starting balance (USD / SOL)", "Введите стартовый баланс (USD / SOL)")}>{empty && <StartBody backend={backend} />}</Modal>;
}
