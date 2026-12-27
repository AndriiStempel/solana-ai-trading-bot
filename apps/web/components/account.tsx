"use client";

import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import * as engine from "@/lib/demo/engine";
import { signedPct, signedUsd, tokens, usd, dateTime } from "@/lib/format";
import { FREE, TOKENS } from "@/lib/tokens";
import { EquityChart } from "./charts";
import { DecisionRow } from "./decisions";
import { useStore } from "./providers";
import { Button, Coin, cx, Num, Panel, StatusDot, Tabs, tone } from "./ui";
import { DEMO_VAULT } from "./tx-dialogs";

type Range = "1" | "7" | "30";

export function Account() {
  const { t, s, now, lang, setPanel, request } = useStore();
  const [range, setRange] = useState<Range>("30");
  const fmt = useCallback((n: number) => usd(lang, n), [lang]);
  const v = engine.valuation(s, now);
  const status = engine.botStatus(s, now);
  const points = useMemo(() => {
    const from = Date.now() - Number(range) * 86_400_000;
    return s.equity.filter((p) => p.t >= from);
  }, [s.equity, range]);

  if (!s.vault) {
    return (
      <div className="mx-auto max-w-xl py-10 text-center">
        <h1 className="mb-3 mt-0 text-3xl font-semibold">{t("Створіть свій сейф", "Create your vault")}</h1>
        <p className="mb-6 text-soft">{t("Перше поповнення відкриє особистий сейф для вашого гаманця. Вивести кошти зможете лише ви.", "Your first deposit opens a personal vault for your wallet. Only you will be able to withdraw.")}</p>
        <Button onClick={() => setPanel("deposit")}><ArrowDownToLine size={19} aria-hidden />{t("Поповнити", "Deposit")}</Button>
        <p className="num mt-6 text-[15px] text-mute">{t("У демо-гаманці", "In the demo wallet")}: {FREE.map((x) => tokens(lang, x, s.wallet[x])).join(" · ")}</p>
      </div>
    );
  }

  const positions = engine.heldItems(s).filter((h) => !FREE.includes(h.sym));
  return (
    <div className="grid gap-4">
      <h1 className="sr-only">{t("Рахунок", "Account")}</h1>
      <section className="rounded-2xl bg-panel p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <p className="m-0 text-soft">{t("Загальний баланс", "Total balance")}</p>
            <p className="m-0 text-[clamp(38px,8vw,60px)] font-semibold leading-tight tracking-[-0.045em]" data-testid="total"><Num value={v.total} format={fmt} /></p>
            <p className={cx("num m-0 font-medium", tone(v.pnl))} data-testid="pnl">
              {signedUsd(lang, v.pnl)}{s.depositedUsd > 0 && ` (${signedPct(lang, v.pnl / s.depositedUsd)})`} <span className="font-normal text-soft">{t("за весь час", "all time")}</span>
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button className="flex-1 sm:flex-none" onClick={() => setPanel("deposit")}><ArrowDownToLine size={19} aria-hidden />{t("Поповнити", "Deposit")}</Button>
            <Button className="flex-1 sm:flex-none" look="quiet" onClick={() => setPanel("withdraw")}><ArrowUpFromLine size={19} aria-hidden />{t("Вивести", "Withdraw")}</Button>
          </div>
        </div>
        <div className="mb-4 mt-6"><Tabs label={t("Період", "Range")} value={range} onChange={setRange} items={[["1", t("День", "Day")], ["7", t("Тиждень", "Week")], ["30", t("Місяць", "Month")]]} /></div>
        {points.length > 1 ? <EquityChart points={points} /> : <p className="grid h-60 place-items-center text-center text-soft">{t("Графік з'явиться, щойно назбирається історія балансу.", "The chart appears once there is some balance history.")}</p>}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <Panel title={t("Вільні кошти", "Free funds")} action={<Num className="text-lg font-semibold" value={v.free} format={fmt} />}>
            <ul className="m-0 grid list-none gap-3 p-0">
              {FREE.map((sym) => (
                <li key={sym} className="flex items-center gap-3">
                  <Coin sym={sym} />
                  <span className="flex-1">{sym}<span className="block text-sm text-mute">{TOKENS[sym].name}</span></span>
                  <span className="num text-right">{usd(lang, engine.usdOf(sym, s.vault![sym], now))}<span className="block text-sm text-mute">{tokens(lang, sym, s.vault![sym])}</span></span>
                </li>
              ))}
            </ul>
          </Panel>
        <Panel title={t("Кошти в позиціях", "Funds in positions")} action={<Num className="text-lg font-semibold" value={v.positions} format={fmt} />}>
          {positions.length === 0 ? (
            <p className="m-0 text-soft">{t("Відкритих позицій немає.", "No open positions.")}</p>
          ) : (
            <ul className="m-0 grid list-none gap-1 p-0">
              {positions.map(({ sym, units }) => {
                const p = engine.positionPnl(s, sym, now);
                return (
                  <li key={sym} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-3 first:border-0 first:pt-0">
                    <Link href={`/market/${sym.toLowerCase()}`} className="flex min-w-40 flex-1 items-center gap-3 text-ink no-underline">
                      <Coin sym={sym} />
                      <span>{sym}<span className="num block text-sm text-mute">{tokens(lang, sym, units)}</span></span>
                    </Link>
                    <span className="num text-right">{usd(lang, p.value)}<span className={cx("block text-sm", tone(p.pnl))}>{signedUsd(lang, p.pnl)} ({signedPct(lang, p.pct)})</span></span>
                    <Button look="quiet" className="w-full !px-4 sm:w-auto" onClick={() => request({
                      title: t(`Продати ${sym}`, `Sell ${sym}`),
                      lines: [{ label: t("Продаєте", "You sell"), value: tokens(lang, sym, units) }, { label: t("Отримаєте в сейф", "Returned to the vault"), value: `≈ ${usd(lang, p.value * 0.9975)} USDC`.replace("$", "") }, { label: t("Комісія мережі", "Network fee"), value: tokens(lang, "SOL", engine.NETWORK_FEE) }, { label: t("Комісія пулу", "Pool fee"), value: "≈ 0.1%" }],
                      note: t("Ціна виконання може трохи відрізнятися від показаної.", "The execution price may differ slightly from the one shown."),
                      cta: t("Перейти до підпису", "Continue to signature"),
                      done: t(`${sym} продано, USDC у сейфі`, `${sym} sold, USDC is in the vault`),
                      apply: (st, at) => engine.sellPosition(st, sym, at),
                    })}>{t("Продати", "Sell")}</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={t("Ваш сейф", "Your vault")}>
            <p className="m-0 font-medium">{DEMO_VAULT}</p>
            <p className="mb-0 mt-1 text-[15px] text-soft">{t("Це демо-адреса, на неї не можна надіслати кошти. Посилання на Solscan з'явиться, коли сейф буде у devnet.", "This is a demo address and cannot receive funds. A Solscan link appears once the vault is on devnet.")}</p>
          </Panel>

      <Panel title={<span className="flex items-center gap-3"><StatusDot status={status} />{{ none: "", running: t("Бот працює", "Bot is running"), stopped: t("Бот зупинений", "Bot is stopped"), expired: t("Дозвіл бота минув", "Bot permission expired") }[status]}</span>} action={<Link href="/bot" className="text-violet">{t("Керувати ботом", "Manage the bot")}</Link>}>
        {status === "running" && <p className="num mt-0 text-soft">{t("Дозвіл діє до", "Permission valid until")} {dateTime(lang, s.permissionUntil)}</p>}
        {s.decisions.slice(0, 3).map((d) => <DecisionRow key={d.id} d={d} />)}
        {!s.decisions.length && <p className="m-0 text-soft">{t("Рішень ще немає.", "No decisions yet.")}</p>}
      </Panel>
    </div>
  );
}
