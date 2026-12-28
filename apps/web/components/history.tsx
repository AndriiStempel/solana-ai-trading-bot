"use client";

import { useState } from "react";
import { dateTime, num, usd } from "@/lib/format";
import { Deals, Journal, Stats } from "./lists";
import { useStore } from "./providers";
import { Empty, Page, Tabs } from "./ui";

export function History() {
  const { t, lang, view } = useStore();
  const [tab, setTab] = useState<"deals" | "moves" | "journal">("deals");
  const { closed, moves, decisions } = view!.state;
  return (
    <Page title={t("Історія", "History")}>
      <Stats view={view!} />
      <Tabs className="mt-6 border-b border-line" label={t("Що показати", "What to show")} value={tab} onChange={setTab} items={[["deals", t("Угоди", "Trades")], ["moves", t("Поповнення й виводи", "Deposits and withdrawals")], ["journal", t("Журнал рішень", "Decision log")]]} />
      <div className="-mx-4">
        {tab === "deals" && <Deals closed={closed} />}
        {tab === "journal" && <Journal decisions={decisions} />}
        {tab === "moves" && (moves.length ? <ul className="m-0 list-none divide-y divide-line p-0">{moves.map((m) => <li key={m.id} className="num flex flex-wrap items-baseline justify-between gap-x-6 px-4 py-3"><span><b>{m.kind === "deposit" ? t("Поповнення", "Deposit") : t("Вивід", "Withdrawal")}</b> <span className="text-soft">{dateTime(lang, m.t)}</span></span><span>{num(lang, m.amount, 4)} {m.sym} <span className="text-soft">≈ {usd(lang, m.usd)}</span></span></li>)}</ul> : <Empty>{t("Переказів ще не було.", "No transfers yet.")}</Empty>)}
      </div>
    </Page>
  );
}
