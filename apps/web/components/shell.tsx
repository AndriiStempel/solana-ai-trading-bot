"use client";

import { motion } from "framer-motion";
import { Bot, CandlestickChart, Ellipsis, History, Vault, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { botStatus } from "@/lib/demo/engine";
import { inFlight, useStore } from "./providers";
import { TxDialogs } from "./tx-dialogs";
import { cx, PageSkeleton, StatusDot } from "./ui";

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="grid size-9 place-items-center rounded-full bg-violet-strong text-white"><Vault size={19} aria-hidden /></span>
      AI Trading Bot
    </span>
  );
}

export function DemoBanner() {
  const { t } = useStore();
  return (
    <p className="m-0 bg-warn px-4 py-1.5 text-center text-sm font-medium text-bg">
      {t("Демо: гаманець, ціни та угоди вигадані. Мережа Solana не використовується.", "Demo: the wallet, prices and trades are invented. The Solana network is not used.")}
    </p>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { t, s, now, ready, tx, panel, setPanel } = useStore();
  const path = usePathname();
  const nav: [string, string, LucideIcon][] = [
    ["/account", t("Рахунок", "Account"), Wallet],
    ["/market", t("Ринок", "Market"), CandlestickChart],
    ["/bot", t("Бот", "Bot"), Bot],
    ["/history", t("Історія", "History"), History],
  ];
  const active = (href: string) => path === href || path.startsWith(href + "/");
  const status = ready ? botStatus(s, now) : "none";
  const statusText = { none: t("Сейфа ще немає", "No vault yet"), stopped: t("Бот зупинений", "Bot stopped"), running: t("Бот працює", "Bot running"), expired: t("Дозвіл бота минув", "Bot permission expired") }[status];

  return (
    <>
      <DemoBanner />
      <header className="sticky top-0 z-30 border-b border-line bg-bg">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="text-ink no-underline"><Logo /></Link>
          <nav aria-label={t("Розділи", "Sections")} className="hidden h-full gap-1 md:flex">
            {[...nav, ["/settings", t("Налаштування", "Settings"), Ellipsis] as const].map(([href, text]) => (
              <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className={cx("relative flex items-center px-3 no-underline transition-colors", active(href) ? "text-ink" : "text-soft hover:text-ink")}>
                {text}
                {active(href) && <motion.span layoutId="nav" className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-violet" />}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {inFlight(tx?.phase) && panel !== "tx" && (
              <button type="button" onClick={() => setPanel("tx")} className="min-h-9 rounded-full bg-violet-deep px-3 text-sm text-ink">{t("Транзакція в дорозі", "Transaction pending")}</button>
            )}
            {ready && (
              <Link href="/bot" className="flex min-h-11 items-center gap-2.5 text-[15px] text-soft no-underline hover:text-ink" aria-label={statusText}>
                <StatusDot status={status} />
                <span className="hidden lg:inline">{statusText}</span>
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-4 pb-32 pt-6 sm:px-6 md:pb-16 md:pt-8">
        {ready ? (
          <motion.div key={path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>{children}</motion.div>
        ) : (
          <PageSkeleton />
        )}
      </main>
      <nav aria-label={t("Нижнє меню", "Bottom menu")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
        {[...nav, ["/settings", t("Ще", "More"), Ellipsis] as [string, string, LucideIcon]].map(([href, text, Icon]) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className={cx("relative flex h-16 flex-col items-center justify-center gap-1 text-[13px] no-underline", active(href) ? "text-ink" : "text-mute")}>
            {active(href) && <motion.span layoutId="tab" className="absolute top-0 h-[3px] w-10 rounded-b bg-violet" />}
            <Icon size={22} aria-hidden />
            {text}
          </Link>
        ))}
      </nav>
      {ready && <TxDialogs />}
    </>
  );
}
