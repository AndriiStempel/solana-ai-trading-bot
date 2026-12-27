"use client";

import Link from "next/link";
import { useMemo } from "react";
import * as engine from "@/lib/demo/engine";
import { price, signedPct, usd } from "@/lib/format";
import { candles, change24h, priceAt } from "@/lib/market";
import { MARKET, TOKENS } from "@/lib/tokens";
import { Sparkline } from "./charts";
import { useStore } from "./providers";
import { Coin, cx, tone } from "./ui";

export function Market() {
  const { t, s, now, lang } = useStore();
  const quarter = Math.floor(now / 900_000);
  const sparks = useMemo(() => MARKET.map((sym) => candles(sym, "1h", 48, quarter * 900_000).map((c) => c.c)), [quarter]);
  return (
    <div>
      <h1 className="mb-1 mt-0 text-3xl font-semibold">{t("Ринок", "Market")}</h1>
      <p className="mb-6 mt-0 text-soft">{t("Демо-ціни. Вони не збігаються з реальними курсами цих токенів.", "Demo prices. They do not match the real rates of these tokens.")}</p>
      <ul className="m-0 grid list-none gap-3 p-0">
        {MARKET.map((sym, i) => {
          const ch = change24h(sym, now);
          const held = s.vault?.[sym] ?? 0;
          return (
            <li key={sym}>
              <Link href={`/market/${sym.toLowerCase()}`} className="grid grid-cols-[minmax(0,1fr)_72px_auto] items-center gap-4 rounded-2xl bg-panel p-4 text-ink no-underline transition-colors hover:bg-raised sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_140px_140px] sm:p-5">
                <span className="flex min-w-0 items-center gap-3"><Coin sym={sym} size={40} /><span className="min-w-0"><span className="block text-lg font-semibold">{sym}</span><span className="block truncate text-sm text-mute">{TOKENS[sym].name}</span></span></span>
                <Sparkline values={sparks[i]} up={sparks[i][47] >= sparks[i][0]} />
                <span className="num text-right"><span className="block text-lg font-semibold">{price(lang, priceAt(sym, now))}</span><span className={cx("block text-[15px]", tone(ch * 100))}>{signedPct(lang, ch)}</span></span>
                <span className="num hidden text-right text-[15px] text-soft sm:block">{held > 0 ? <>{t("У сейфі", "In vault")}<span className="block text-ink">{usd(lang, engine.usdOf(sym, held, now))}</span></> : t("Немає в сейфі", "Not in vault")}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[15px] text-mute">{t("Зміна за 24 години, мініграфік за 48 годин.", "24-hour change; the small chart covers 48 hours.")}</p>
    </div>
  );
}
