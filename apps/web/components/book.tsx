"use client";

import { useEffect, useState } from "react";
import { compact, price, time } from "@/lib/format";
import type { Books, Line } from "@/lib/server/books";
import type { Venue } from "@/lib/market/books";
import { useStore } from "./providers";
import { cx, Empty, Skeleton } from "./ui";

/** Orders further than this from the price do not count as depth. */
const NEAR = 0.05;
const ROWS = 7;
const VENUES: Venue[] = ["Phoenix", "Manifest", "OpenBook"];

/** Orders near the price, those of one exchange at one shown price added up. */
export function near(lines: Line[], now: number, show: (p: number) => string) {
  const out: (Line & { usd: number; label: string })[] = [];
  for (const x of lines) {
    if (Math.abs(x.price / now - 1) > NEAR) continue;
    const label = show(x.price);
    const same = out.find((o) => o.label === label && o.venue === x.venue);
    if (same) same.usd += x.price * x.size;
    else out.push({ ...x, label, usd: x.price * x.size });
  }
  return out.filter((x) => x.usd >= 1);
}

/** The real order book: resting orders of on-chain exchanges, unlike the depth computed from quotes. */
export function BookView({ mint, now }: { mint: string; now: number }) {
  const { t, lang } = useStore();
  const [got, setGot] = useState<{ mint: string; data: Books | "none" | "failed" } | null>(null);
  useEffect(() => {
    let on = true;
    const load = () =>
      fetch(`/api/books?mint=${mint}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((x: Books | { none: true }) => on && setGot({ mint, data: "none" in x ? "none" : x }))
        .catch(() => on && setGot((old) => (old?.mint === mint && typeof old.data === "object" ? old : { mint, data: "failed" })));
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 20_000);
    return () => { on = false; clearInterval(timer); };
  }, [mint]);

  const data = got?.mint === mint ? got.data : null;
  if (!data) return <Skeleton className="m-4 h-56" />;
  if (data === "none") return <Empty>{t("Для цієї пари немає ордербука із заявками біля ціни. Вона торгується через пули.", "This pair has no order book with orders near the price. It trades through pools.", "Для этой пары нет ордербука с заявками у цены. Она торгуется через пулы.")}</Empty>;
  if (data === "failed") return <Empty>{t("Мережа Solana зараз не відповідає. Спробую ще раз за 20 секунд.", "The Solana network is not answering. Trying again in 20 seconds.", "Сеть Solana сейчас не отвечает. Попробую снова через 20 секунд.")}</Empty>;

  const show = (p: number) => price(lang, p);
  const [asks, bids] = [near(data.asks, now, show), near(data.bids, now, show)];
  const top = [asks.slice(0, ROWS), bids.slice(0, ROWS)];
  const max = Math.max(1, ...top.flat().map((x) => x.usd));
  const total = (xs: { usd: number }[]) => xs.reduce((a, x) => a + x.usd, 0);
  const quiet = data.venues.filter((v) => ![...asks, ...bids].some((x) => x.venue === v));
  const absent = VENUES.filter((v) => !data.venues.includes(v));
  const line = (x: (typeof asks)[number], ask: boolean) => (
    <li key={`${x.venue}${x.label}`} className="relative grid grid-cols-[1fr_auto_1fr] px-4 py-[3px]">
      <span aria-hidden className={cx("absolute inset-y-px right-0", ask ? "bg-loss-deep" : "bg-gain-deep")} style={{ width: `${Math.sqrt(x.usd / max) * 100}%` }} />
      <span className={cx("relative", ask ? "text-loss" : "text-gain")}>{x.label}</span><span className="relative text-mute">{x.venue}</span><span className="relative text-right">{compact(lang, x.usd)}</span>
    </li>
  );
  return (
    <div className="num pb-4">
      <p className="m-0 px-4 py-2 text-sm text-mute">{t("Справжні заявки, які зараз стоять у мережі, до 5% від ціни. Суми в доларах.", "Real orders resting on chain right now, within 5% of the price. Sums in dollars.", "Настоящие заявки, которые сейчас стоят в сети, до 5% от цены. Суммы в долларах.")}</p>
      {asks.length + bids.length === 0 ? <Empty>{t("Заявок біля ціни зараз немає.", "No orders near the price right now.", "Заявок у цены сейчас нет.")}</Empty> : (
        <>
          <ul aria-label={t("Заявки на продаж", "Sell orders", "Заявки на продажу")} className="m-0 flex list-none flex-col-reverse p-0">{top[0].map((x) => line(x, true))}</ul>
          <div className="my-1 border-y border-line px-4 py-1.5"><b className="text-xl">{price(lang, now)}</b></div>
          <ul aria-label={t("Заявки на купівлю", "Buy orders", "Заявки на покупку")} className="m-0 list-none p-0">{top[1].map((x) => line(x, false))}</ul>
          <p className="m-0 flex justify-between px-4 pt-3 text-[15px]"><span className="text-gain">{t("купівля", "buy", "покупка")} {compact(lang, total(bids))}</span><span className="text-loss">{t("продаж", "sell", "продажа")} {compact(lang, total(asks))}</span></p>
        </>
      )}
      <p className="mb-0 px-4 pt-2 text-sm text-mute">
        {quiet.length > 0 && t(`${quiet.join(", ")}: заявки є, але далеко від ціни. `, `${quiet.join(", ")}: orders exist, but far from the price. `, `${quiet.join(", ")}: заявки есть, но далеко от цены. `)}
        {absent.length > 0 && t(`${absent.join(", ")}: для цієї пари заявок немає. `, `${absent.join(", ")}: no orders for this pair. `, `${absent.join(", ")}: для этой пары заявок нет. `)}
        {t(`Оновлено ${time(lang, data.t, true)}. Бот рахує вплив угод за котируваннями Jupiter.`, `Updated ${time(lang, data.t, true)}. The bot computes the impact of trades from Jupiter quotes.`, `Обновлено ${time(lang, data.t, true)}. Бот считает влияние сделок по котировкам Jupiter.`)}
      </p>
    </div>
  );
}
