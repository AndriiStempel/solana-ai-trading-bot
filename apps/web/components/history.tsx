"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, ChevronDown, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import type { Tx } from "@/lib/demo/engine";
import { day, dateTime, price, signedTokens, signedUsd, time, usd } from "@/lib/format";
import { reasonText, txText } from "@/lib/text";
import { useStore } from "./providers";
import { Button, cx, Panel, Tabs, tone } from "./ui";

type Filter = "all" | "trade" | "deposit" | "withdraw" | "other";
const kindOf = (tx: Tx): Filter => (tx.kind === "trade" || tx.kind === "deposit" || tx.kind === "withdraw" ? tx.kind : "other");
const ICON = { trade: ArrowLeftRight, deposit: ArrowDownToLine, withdraw: ArrowUpFromLine, other: SlidersHorizontal, all: SlidersHorizontal };

export function History() {
  const { t, s, lang } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [count, setCount] = useState(25);
  const closed = s.txs.filter((x) => x.pnl !== undefined);
  const wins = closed.filter((x) => x.pnl! > 0);
  const losses = closed.filter((x) => x.pnl! <= 0);
  const sum = (xs: Tx[]) => xs.reduce((a, x) => a + x.pnl!, 0);
  const rows = s.txs.filter((x) => filter === "all" || kindOf(x) === filter);
  const shown = rows.slice(0, count);

  return (
    <div className="grid gap-4">
      <h1 className="m-0 text-3xl font-semibold">{t("Історія", "History")}</h1>
      {closed.length > 0 && (
        <Panel title={t("Закриті угоди", "Closed trades")}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
            {([[t("Прибуткові", "Winning"), wins], [t("Збиткові", "Losing"), losses]] as const).map(([name, xs]) => (
              <div key={name}><p className="m-0 text-soft">{name}: <span className="num text-ink">{xs.length}</span></p><p className={cx("num m-0 text-xl font-semibold", tone(sum(xs)))}>{signedUsd(lang, sum(xs))}</p></div>
            ))}
            <div className="col-span-2 sm:col-span-1"><p className="m-0 text-soft">{t("Разом після комісій пулу", "Net of pool fees")}</p><p className={cx("num m-0 text-xl font-semibold", tone(sum(closed)))}>{signedUsd(lang, sum(closed))}</p></div>
          </div>
        </Panel>
      )}
      <Tabs label={t("Тип операції", "Type")} value={filter} onChange={(v) => { setFilter(v); setCount(25); }} items={[["all", t("Усе", "All")], ["trade", t("Угоди", "Trades")], ["deposit", t("Поповнення", "Deposits")], ["withdraw", t("Виводи", "Withdrawals")], ["other", t("Керування", "Controls")]]} />
      <Panel>
        {!rows.length && <p className="m-0 text-soft">{t("Тут ще порожньо.", "Nothing here yet.")}</p>}
        {shown.map((tx, i) => {
          const Icon = ICON[kindOf(tx)];
          const label = day(lang, tx.t);
          const sold = tx.pnl !== undefined;
          const main = tx.kind === "trade" ? `${sold ? t("Продаж", "Sold") : t("Купівля", "Bought")} ${sold ? tx.deltas[0].sym : tx.deltas[1].sym}` : txText(t, tx.kind);
          return (
            <div key={tx.id}>
              {(i === 0 || day(lang, shown[i - 1].t) !== label) && <h2 className={cx("mb-1 text-[15px] font-medium text-mute", i ? "mt-6" : "mt-0")}>{label}</h2>}
              <details className="group border-b border-line">
                <summary className="flex min-h-14 list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-raised text-soft"><Icon size={17} aria-hidden /></span>
                  <span className="min-w-0 flex-1">{main}<span className="num block text-sm text-mute">{time(lang, tx.t)}{tx.reason && `, ${reasonText(t, tx.reason).toLowerCase()}`}{tx.kind === "trade" && tx.by === "owner" && `, ${t("вручну", "manual")}`}</span></span>
                  {tx.usd > 0 && <span className="num text-right">{usd(lang, tx.usd)}{sold && <span className={cx("block text-sm", tone(tx.pnl!))}>{signedUsd(lang, tx.pnl!)}</span>}</span>}
                  <ChevronDown size={18} aria-hidden className="shrink-0 text-mute transition-transform group-open:rotate-180" />
                </summary>
                <dl className="num m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 pb-4 text-[15px] sm:pl-12 [&_dd]:m-0 [&_dd]:text-right sm:[&_dd]:text-left [&_dt]:text-soft">
                  {tx.deltas.map((d) => <div key={d.sym} className="contents"><dt>{t("Зміна в сейфі", "Vault change")}</dt><dd>{signedTokens(lang, d.sym, d.units)}</dd></div>)}
                  {tx.price && tx.kind === "trade" && <><dt>{t("Ціна", "Price")}</dt><dd>{price(lang, tx.price)}</dd></>}
                  <dt>{t("Підписав", "Signed by")}</dt><dd>{tx.by === "bot" ? t("ключ бота", "bot key") : t("ви", "you")}</dd>
                  <dt>{t("Час", "Time")}</dt><dd>{dateTime(lang, tx.t)}</dd>
                  <dt>Signature</dt><dd className="break-all">{tx.id} <span className="text-mute">({t("демо, у мережі її немає", "demo, not on-chain")})</span></dd>
                </dl>
              </details>
            </div>
          );
        })}
        {rows.length > count && <Button look="quiet" className="mt-4 w-full" onClick={() => setCount(count + 25)}>{t("Показати ще", "Show more")}</Button>}
      </Panel>
    </div>
  );
}
