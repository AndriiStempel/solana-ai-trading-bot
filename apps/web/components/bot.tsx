"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Play, Square } from "lucide-react";
import { useState } from "react";
import * as engine from "@/lib/demo/engine";
import { dateTime, pct, tokens, usd } from "@/lib/format";
import { LIMIT_RANGE, validLimits, type Limits } from "@/lib/risk";
import { strategyText } from "@/lib/text";
import { POSITION } from "@/lib/tokens";
import { DecisionRow } from "./decisions";
import { BOT_EVERY_MS, useStore } from "./providers";
import { Button, Coin, cx, Panel, StatusDot, Tabs } from "./ui";

type NumKey = keyof typeof LIMIT_RANGE;
type Draft = Record<NumKey, string> & { tokens: Limits["tokens"]; strategy: engine.Strategy };
const toDraft = (l: Limits, strategy: engine.Strategy): Draft => ({
  maxTradeUsd: String(l.maxTradeUsd), dailyLimitUsd: String(l.dailyLimitUsd), maxSlippageBps: String(l.maxSlippageBps / 100),
  stopLossPct: String(l.stopLossPct), takeProfitPct: String(l.takeProfitPct), permissionDays: String(l.permissionDays), tokens: l.tokens, strategy,
});
const num = (v: string) => (/^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(",", ".")) : NaN);
const parse = (d: Draft): Limits => ({
  maxTradeUsd: num(d.maxTradeUsd), dailyLimitUsd: num(d.dailyLimitUsd), maxSlippageBps: Math.round(num(d.maxSlippageBps) * 100),
  stopLossPct: num(d.stopLossPct), takeProfitPct: num(d.takeProfitPct), permissionDays: Math.floor(num(d.permissionDays)), tokens: d.tokens,
});

export function Bot() {
  const { t, s, now, lang, request, setPanel } = useStore();
  const [draft, setDraft] = useState<Draft>(() => toDraft(s.limits, s.strategy));
  const [filter, setFilter] = useState<"all" | engine.Outcome>("all");
  const [count, setCount] = useState(6);
  const status = engine.botStatus(s, now);
  const fee = { label: t("Комісія мережі", "Network fee"), value: tokens(lang, "SOL", engine.NETWORK_FEE) };
  const cta = t("Перейти до підпису", "Continue to signature");

  if (!s.vault) {
    return (
      <div className="mx-auto max-w-xl py-10 text-center">
        <h1 className="mb-3 mt-0 text-3xl font-semibold">{t("Боту потрібен ваш сейф", "The bot needs your vault")}</h1>
        <p className="mb-6 text-soft">{t("Спершу поповніть рахунок. Бот почне торгувати лише після того, як ви окремо його запустите.", "Deposit first. The bot trades only after you start it separately.")}</p>
        <Button onClick={() => setPanel("deposit")}>{t("Поповнити", "Deposit")}</Button>
      </div>
    );
  }

  const feed = s.decisions.filter((d) => filter === "all" || d.outcome === filter);
  const limits = parse(draft);
  const valid = validLimits(limits);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(s.limits, s.strategy));
  const spent = engine.spentToday(s, now);
  const start = () => request({
    title: t("Запустити бота", "Start the bot"),
    lines: [
      { label: t("Стратегія", "Strategy"), value: strategyText(t, s.strategy).name },
      { label: t("Одна купівля", "One purchase"), value: t(`до ${usd(lang, s.limits.maxTradeUsd, 0)}`, `up to ${usd(lang, s.limits.maxTradeUsd, 0)}`) },
      { label: t("Купівлі за день", "Purchases per day"), value: t(`до ${usd(lang, s.limits.dailyLimitUsd, 0)}`, `up to ${usd(lang, s.limits.dailyLimitUsd, 0)}`) },
      { label: t("Дозвіл діє", "Permission lasts"), value: t(`${s.limits.permissionDays} дн.`, `${s.limits.permissionDays} days`) },
      fee,
    ],
    note: t("Бот може програти гроші в межах цих лімітів. Він не може вивести кошти із сейфа.", "The bot can lose money within these limits. It cannot withdraw funds from the vault."),
    cta, done: t("Бота запущено", "The bot is running"), apply: (st, at) => engine.startBot(st, at),
  });
  const stop = () => request({
    title: t("Зупинити бота", "Stop the bot"),
    lines: [{ label: t("Відкриті позиції", "Open positions"), value: engine.heldItems(s, POSITION).map((h) => h.sym).join(", ") || t("немає", "none") }, fee],
    note: t("Позиції залишаться відкритими, і stop-loss більше не спрацює. Продати їх можна на сторінці рахунку.", "Positions stay open and stop-loss will no longer fire. You can sell them on the account page."),
    cta, done: t("Бота зупинено", "The bot is stopped"), apply: (st, at) => engine.stopBot(st, at),
  });
  const save = () => request({
    title: t("Нові ліміти", "New limits"),
    lines: [
      { label: t("Стратегія", "Strategy"), value: strategyText(t, draft.strategy).name },
      { label: t("Угода / день", "Trade / day"), value: `${usd(lang, limits.maxTradeUsd, 0)} / ${usd(lang, limits.dailyLimitUsd, 0)}` },
      { label: "Slippage", value: pct(lang, limits.maxSlippageBps / 100, 2) },
      { label: "Stop-loss / take-profit", value: `${pct(lang, limits.stopLossPct, 1)} / ${pct(lang, limits.takeProfitPct, 1)}` },
      { label: t("Токени", "Tokens"), value: limits.tokens.join(", ") },
      fee,
    ],
    note: t("Ліміти зберігаються в контракті, тому зміна потребує вашого підпису. Новий термін дозволу почне діяти з наступного запуску.", "Limits are stored in the contract, so a change needs your signature. A new permission length applies from the next start."),
    cta, done: t("Ліміти оновлено", "Limits updated"), apply: (st, at) => engine.setLimits(st, limits, draft.strategy, at),
  });

  const field = (k: NumKey, label: string, unit: string, hint?: string) => {
    const [min, max] = LIMIT_RANGE[k];
    const scale = k === "maxSlippageBps" ? 100 : 1;
    const bad = !(limits[k] >= min && limits[k] <= max) || (k === "maxTradeUsd" && limits.maxTradeUsd > limits.dailyLimitUsd);
    return (
      <div key={k}>
        <label htmlFor={k} className="mb-1.5 block text-soft">{label}</label>
        <div className={cx("flex items-center rounded-xl bg-raised px-4 focus-within:outline-2", bad ? "outline-2 outline-loss" : "outline-violet")}>
          <input id={k} inputMode="decimal" autoComplete="off" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-invalid={bad} aria-describedby={`${k}-hint`} className="num min-h-11 w-full min-w-0 bg-transparent outline-none" />
          <span className="text-mute">{unit}</span>
        </div>
        <p id={`${k}-hint`} className={cx("mb-0 mt-1 text-sm", bad ? "text-loss" : "text-mute")}>
          {bad ? (limits.maxTradeUsd > limits.dailyLimitUsd && k === "maxTradeUsd" ? t("Не більше за денний ліміт", "No more than the daily limit") : t(`Від ${min / scale} до ${max / scale}`, `From ${min / scale} to ${max / scale}`)) : hint}
        </p>
      </div>
    );
  };

  return (
    <div className="grid gap-4">
      <h1 className="sr-only">{t("Бот", "Bot")}</h1>
      <section className={cx("rounded-2xl p-5 transition-colors sm:p-6", status === "running" ? "bg-gain-deep" : status === "expired" ? "bg-warn-deep" : "bg-panel")}>
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="m-0 flex items-center gap-4 text-2xl font-semibold sm:text-3xl"><StatusDot status={status} />{{ none: "", running: t("Бот працює", "Bot is running"), stopped: t("Бот зупинений", "Bot is stopped"), expired: t("Дозвіл бота минув", "Bot permission expired") }[status]}</p>
            <p className="num mb-0 mt-1.5 text-soft">
              {status === "running" ? <>{strategyText(t, s.strategy).name}. {t("Дозвіл до", "Permission until")} {dateTime(lang, s.permissionUntil)}</> : status === "expired" ? t("Бот нічого не може зробити, зокрема stop-loss. Запустіть його знову, щоб продовжити дозвіл.", "The bot can do nothing, stop-loss included. Start it again to renew the permission.") : t("Кошти в сейфі, нових угод не буде.", "Funds are in the vault; there will be no new trades.")}
            </p>
          </div>
          <div className="flex gap-2">
            {status !== "running" && <Button onClick={start}><Play size={18} aria-hidden />{t("Запустити", "Start")}</Button>}
            {status !== "stopped" && <Button look="danger" onClick={stop}><Square size={17} aria-hidden />{t("Зупинити", "Stop")}</Button>}
          </div>
        </div>
        <div className="mt-5">
          <div className="num mb-2 flex justify-between text-[15px]"><span className="text-soft">{t("Куплено сьогодні (UTC)", "Bought today (UTC)")}</span><span>{usd(lang, spent)} / {usd(lang, s.limits.dailyLimitUsd, 0)}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-bg"><motion.div className="h-full rounded-full bg-violet" initial={false} animate={{ width: `${Math.min(100, (spent / s.limits.dailyLimitUsd) * 100)}%` }} /></div>
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={t("Стрічка рішень", "Decision feed")} action={<Tabs label={t("Фільтр", "Filter")} value={filter} onChange={setFilter} items={[["all", t("Усі", "All")], ["executed", t("Угоди", "Trades")], ["rejected", t("Заблоковані", "Blocked")]]} />} className="lg:order-2">
          <p className="mt-0 text-[15px] text-mute">{t(`У демо бот аналізує ринок кожні ${BOT_EVERY_MS / 1000} секунд, поки сторінка відкрита.`, `In the demo the bot analyses the market every ${BOT_EVERY_MS / 1000} seconds while this page is open.`)}</p>
          <AnimatePresence initial={false}>
            {feed.slice(0, count).map((d) => (
              <motion.div key={d.id} layout="position" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="border-t border-line"><DecisionRow d={d} /></motion.div>
            ))}
          </AnimatePresence>
          {feed.length > count && <Button look="quiet" className="mt-3 w-full" onClick={() => setCount(count + 10)}>{t("Показати ще", "Show more")}</Button>}
          {!s.decisions.length && <p className="mb-0 text-soft">{t("Рішень ще немає. Вони з'являться після запуску.", "No decisions yet. They appear after you start the bot.")}</p>}
        </Panel>
        <form onSubmit={(e) => { e.preventDefault(); if (valid && dirty) save(); }} className="grid gap-4">
          <Panel title={t("Стратегія", "Strategy")}>
            <div className="grid gap-2">
              {(["trend", "reversion", "careful"] as const).map((k) => {
                const x = strategyText(t, k);
                return (
                  <label key={k} className={cx("flex cursor-pointer gap-3 rounded-xl p-4 transition-colors", draft.strategy === k ? "bg-violet-deep outline-2 outline-violet" : "bg-raised hover:bg-line")}>
                    <input type="radio" name="strategy" checked={draft.strategy === k} onChange={() => setDraft({ ...draft, strategy: k })} className="mt-1 size-4 shrink-0 accent-violet" />
                    <span><span className="block font-medium">{x.name}</span><span className="block text-[15px] text-soft">{x.about}</span></span>
                  </label>
                );
              })}
            </div>
          </Panel>
          <Panel title={t("Ліміти, які перевіряє контракт", "Limits checked by the contract")}>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {field("maxTradeUsd", t("Одна купівля", "One purchase"), "$", t("Найбільша сума однієї угоди", "Largest single trade"))}
              {field("dailyLimitUsd", t("Купівлі за день", "Purchases per day"), "$", t("Продаж позиції не обмежується", "Selling a position is not limited"))}
              {field("maxSlippageBps", "Slippage", "%", t("І відхилення від ціни Pyth", "Also the distance from the Pyth price"))}
              {field("permissionDays", t("Термін дозволу", "Permission length"), t("дн.", "days"), t("Потім бот не може торгувати", "After that the bot cannot trade"))}
            </div>
            <fieldset className="m-0 mt-4 border-0 p-0">
              <legend className="mb-2 text-soft">{t("Дозволені токени", "Allowed tokens")}</legend>
              <div className="flex flex-wrap gap-2">
                {POSITION.map((sym) => {
                  const on = draft.tokens.includes(sym);
                  return (
                    <label key={sym} className={cx("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3", on ? "bg-violet-deep outline-1 outline-violet" : "bg-raised text-mute")}>
                      <input type="checkbox" checked={on} onChange={() => setDraft({ ...draft, tokens: POSITION.filter((x) => (x === sym ? !on : draft.tokens.includes(x))) })} className="size-4 accent-violet" />
                      <Coin sym={sym} size={22} />{sym}
                    </label>
                  );
                })}
              </div>
              {!draft.tokens.length && <p className="mb-0 mt-2 text-sm text-loss">{t("Виберіть хоча б один токен", "Choose at least one token")}</p>}
            </fieldset>
          </Panel>
          <Panel title={t("Правила виходу, які виконує бот", "Exit rules run by the bot")}>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {field("stopLossPct", "Stop-loss", "%", t("Продати за такого збитку", "Sell at this loss"))}
              {field("takeProfitPct", "Take-profit", "%", t("Продати за такого прибутку", "Sell at this profit"))}
            </div>
            <p className="mb-0 mt-3 text-[15px] text-warn">{t("Stop-loss не гарантує ціну. За різкого падіння збиток може бути більшим, а за вимкненого бота правило не працює.", "Stop-loss does not guarantee a price. In a sharp drop the loss can be larger, and the rule does not work while the bot is off.")}</p>
          </Panel>
          <div className="flex gap-2">
            <Button type="submit" disabled={!valid || !dirty} className="flex-1">{t("Зберегти ліміти", "Save limits")}</Button>
            {dirty && <Button look="quiet" onClick={() => setDraft(toDraft(s.limits, s.strategy))}>{t("Скасувати", "Discard")}</Button>}
          </div>
        </form>
      </div>
    </div>
  );
}
