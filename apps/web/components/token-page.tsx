"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import * as engine from "@/lib/demo/engine";
import { fromUnits, TOKENS, type Tradable } from "@/lib/tokens";
import { pct, price, signedPct, signedUsd, tokens, usd } from "@/lib/format";
import { change24h, priceAt, signals, type Timeframe } from "@/lib/market";
import { CandleChart, type Overlays } from "./charts";
import { DecisionRow } from "./decisions";
import { useStore } from "./providers";
import { Coin, cx, Panel, Tabs, tone } from "./ui";

export function TokenPage({ sym }: { sym: Tradable }) {
  const { t, s, now, lang } = useStore();
  const [tf, setTf] = useState<Timeframe>("1h");
  const [show, setShow] = useState<Overlays>({ ema: true, rsi: true, volume: true });
  const p = priceAt(sym, now);
  const ch = change24h(sym, now);
  const sig = signals(sym, now);
  const spread = sig.ema20 / sig.ema50 - 1;
  const units = s.vault?.[sym] ?? 0;
  const pos = engine.positionPnl(s, sym, now);
  const entry = pos.cost > 0 && units > 0 ? pos.cost / fromUnits(sym, units) : undefined;
  const mine = s.decisions.filter((d) => d.token === sym).slice(0, 5);
  const view = Math.abs(spread) < 0.004 ? t("Боковий рух", "Sideways") : spread > 0 ? t("Висхідний тренд", "Uptrend") : t("Низхідний тренд", "Downtrend");
  const heat = sig.rsi > 70 ? t("перекупленість, ризик відкату", "overbought, a pullback is possible") : sig.rsi < 30 ? t("перепроданість, можливий відскок", "oversold, a bounce is possible") : t("без крайнощів", "no extremes");

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3 sm:gap-5">
        <Link href="/market" aria-label={t("До ринку", "Back to market")} className="-ml-3 grid size-11 shrink-0 place-items-center rounded-xl text-soft hover:bg-raised"><ArrowLeft size={21} /></Link>
        <Coin sym={sym} size={40} />
        <div className="min-w-0 flex-1"><h1 className="m-0 text-2xl font-semibold leading-tight">{sym}</h1><p className="m-0 text-[15px] text-mute">{TOKENS[sym].name}, {t("демо-ціна", "demo price")}</p></div>
        <div className="num text-right"><p className="m-0 text-2xl font-semibold leading-tight">{price(lang, p)}</p><p className={cx("m-0 text-[15px]", tone(ch * 100))}>{signedPct(lang, ch)} {t("за добу", "in 24h")}</p></div>
      </header>
      <section className="rounded-2xl bg-panel p-3 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Tabs label={t("Інтервал", "Interval")} value={tf} onChange={setTf} items={[["15m", t("15 хв", "15m")], ["1h", t("1 год", "1h")], ["4h", t("4 год", "4h")], ["1d", t("1 день", "1d")]]} />
          <div className="flex gap-2">
            {([["ema", "EMA"], ["rsi", "RSI"], ["volume", t("Обсяг", "Volume")]] as const).map(([k, name]) => (
              <button key={k} type="button" aria-pressed={show[k]} onClick={() => setShow({ ...show, [k]: !show[k] })} className={cx("min-h-9 rounded-lg px-3 text-[15px]", show[k] ? "bg-violet-deep text-ink outline-1 outline-violet" : "bg-raised text-mute")}>{name}</button>
            ))}
          </div>
        </div>
        <CandleChart sym={sym} tf={tf} show={show} now={now} trades={entry ? { price: entry, label: t("вхід", "entry") } : undefined} />
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={t("Аналіз", "Analysis")}>
          <p className="mt-0 text-xl font-semibold">{view}</p>
          <p>{t(
            `Коротка середня (EMA 20) ${spread >= 0 ? "вища" : "нижча"} за довгу (EMA 50) на ${pct(lang, Math.abs(spread) * 100, 2)}. RSI ${sig.rsi.toFixed(0)}: ${heat}. Типовий розмах за годину ${pct(lang, sig.atrPct * 100, 2)}.`,
            `The short average (EMA 20) is ${pct(lang, Math.abs(spread) * 100, 2)} ${spread >= 0 ? "above" : "below"} the long one (EMA 50). RSI ${sig.rsi.toFixed(0)}: ${heat}. Typical hourly range ${pct(lang, sig.atrPct * 100, 2)}.`,
          )}</p>
          <p className="mb-0 text-[15px] text-mute">{t("У демо текст складають правила з індикаторів, а не LLM. Це не фінансова порада.", "In the demo this text is built by rules from the indicators, not by an LLM. It is not financial advice.")}</p>
        </Panel>
        <Panel title={t("У вашому сейфі", "In your vault")}>
          {units === 0 ? <p className="m-0 text-soft">{sym === "SOL" ? t("SOL у сейфі немає.", "No SOL in the vault.") : t("Відкритої позиції немає.", "No open position.")}</p> : (
            <>
              <p className="num mt-0 text-xl font-semibold">{usd(lang, pos.value)}</p>
              <p className="num mb-0 text-soft">{tokens(lang, sym, units)}{entry && <>, {t("вхід", "entry")} {price(lang, entry)}, <span className={tone(pos.pnl)}>{signedUsd(lang, pos.pnl)} ({signedPct(lang, pos.pct)})</span></>}</p>
            </>
          )}
        </Panel>
      </div>
      {sym !== "SOL" && (
        <Panel title={t(`Рішення бота щодо ${sym}`, `Bot decisions on ${sym}`)}>
          {mine.length ? mine.map((d) => <DecisionRow key={d.id} d={d} />) : <p className="m-0 text-soft">{t("Рішень ще немає.", "No decisions yet.")}</p>}
        </Panel>
      )}
    </div>
  );
}
