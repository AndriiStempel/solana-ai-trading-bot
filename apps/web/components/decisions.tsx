"use client";

import { Check, ChevronDown, X } from "lucide-react";
import type { Decision } from "@/lib/demo/engine";
import { dateTime, pct, usd } from "@/lib/format";
import type { Check as RiskCheck } from "@/lib/risk";
import { checkText, outcomeText, reasonText } from "@/lib/text";
import { useStore } from "./providers";
import { Coin, cx } from "./ui";

export function DecisionRow({ d }: { d: Decision }) {
  const { t, lang } = useStore();
  const value = (c: RiskCheck) => {
    if (c.actual === undefined || c.limit === undefined) return "";
    const f = (n: number) => (c.id === "slippage" || c.id === "oracle" ? pct(lang, n / 100, 2) : c.id === "confidence" ? pct(lang, n * 100) : usd(lang, n));
    return `${f(c.actual)} / ${f(c.limit)}`;
  };
  const failed = d.checks.find((c) => !c.ok);
  const what = d.action === "buy" ? t("Купити", "Buy") : d.action === "sell" ? t("Продати", "Sell") : t("Чекати", "Hold");
  return (
    <details className="group border-t border-line first-of-type:border-0">
      <summary className="flex min-h-14 list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <Coin sym={d.token} size={30} />
        <span className="min-w-0 flex-1">
          <span className="num block">{what} {d.token}{d.action !== "hold" && ` · ${usd(lang, d.sizeUsd)}`}</span>
          <span className="block text-[15px] text-soft">{reasonText(t, d.reason)}{d.outcome === "rejected" && failed && `. ${t("Не пройшло", "Failed")}: ${checkText(t, failed.id).toLowerCase()}`}</span>
        </span>
        <span className="num shrink-0 text-right text-sm text-mute">
          <span className={cx("block font-medium", d.outcome === "executed" ? "text-gain" : d.outcome === "rejected" ? "text-warn" : "text-soft")}>{outcomeText(t, d.outcome)}</span>
          {dateTime(lang, d.t)}
        </span>
        <ChevronDown size={18} aria-hidden className="shrink-0 text-mute transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 pb-4 pl-0 sm:grid-cols-2 sm:pl-[42px]">
        <div>
          <p className="mb-2 mt-0 text-[15px] text-soft">{t("Відповідь моделі (демо, замість LLM працюють правила)", "Model output (demo: rules stand in for the LLM)")}</p>
          <pre className="m-0 whitespace-pre-wrap break-words rounded-xl bg-bg p-3 text-[13px] text-soft">{d.raw}</pre>
        </div>
        <div>
          <p className="mb-2 mt-0 text-[15px] text-soft">{t("Перевірки ризик-модуля", "Risk module checks")}</p>
          {d.checks.length === 0 ? <p className="m-0 text-[15px]">{t("Угоди не запропоновано, перевіряти нічого.", "No trade was proposed, so there is nothing to check.")}</p> : (
            <ul className="m-0 grid list-none gap-1.5 p-0 text-[15px]">
              {d.checks.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  {c.ok ? <Check size={16} className="shrink-0 text-gain" aria-label={t("пройдено", "passed")} /> : <X size={16} className="shrink-0 text-loss" aria-label={t("не пройдено", "failed")} />}
                  <span className="flex-1">{checkText(t, c.id)}</span>
                  <span className="num text-sm text-mute">{value(c)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}
