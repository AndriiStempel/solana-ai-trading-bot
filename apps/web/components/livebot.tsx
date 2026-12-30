"use client";

import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/format";
import { analyzeMarket } from "@/lib/terminal/analyst";
import { fetchPrices } from "@/lib/market/jupiter";
import { BAR } from "@/lib/terminal/signals";
import type { Candle } from "@/lib/terminal/types";
import { useStore } from "./providers";
import { cx, Page, Switch, tone } from "./ui";

const COST = 0.0025; // round-trip as a fraction of the leveraged position: fee + slippage + funding
const PAIRS = [
  { sym: "SOL/USDC", mint: "So11111111111111111111111111111111111111112" },
  { sym: "JUP/USDC", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { sym: "BONK/USDC", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
];

type Pos = { entry: number; margin: number; lev: number };
type Log = { t: number; sym: string; entry: number; exit: number; move: number; pnl: number; status: "win" | "loss" | "liq" };
type Acct = {
  equity: number; positions: Record<string, Pos>; prices: Record<string, number>;
  log: Log[]; wins: number; winSum: number; lossN: number; lossSum: number; liqs: number;
};

function fresh(): Acct { return { equity: 1000, positions: {}, prices: {}, log: [], wins: 0, winSum: 0, lossN: 0, lossSum: 0, liqs: 0 }; }

async function candlesFor(mint: string): Promise<Candle[] | null> {
  try {
    const r = await fetch(`/api/history?mint=${mint}`); // works on every host; /api/candles needs a server of one's own
    if (r.status !== 200) return null; // 202 = source busy, the next tick tries again
    const data = (await r.json()) as Candle[];
    /* Signals were tested on closed candles only, so the one still forming is left out. */
    const closed = Array.isArray(data) ? data.filter((c) => c.t + BAR <= Date.now()) : [];
    return closed.length > 25 ? closed : null;
  } catch { return null; }
}

export function LiveBot() {
  const { t, lang } = useStore();
  const [lev, setLev] = useState(3);
  const [risk, setRisk] = useState(1);
  const [stop, setStop] = useState(3);
  const [quick, setQuick] = useState(true);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const acct = useRef<Acct>(fresh());
  const used = useRef<Record<string, number>>({});
  const [, force] = useState(0);
  const cfg = useRef({ lev, risk, stop, quick });
  cfg.current = { lev, risk, stop, quick };

  function close(sym: string, now: number) {
    const a = acct.current, pos = a.positions[sym];
    if (!pos) return;
    const move = now / pos.entry - 1;
    let pnl = pos.margin * (move - COST) * pos.lev, liq = false;
    if (move * pos.lev <= -1) { pnl = -pos.margin; liq = true; a.liqs++; }
    a.equity += pnl;
    const win = pnl > 0;
    if (win) { a.wins++; a.winSum += pnl; } else { a.lossN++; a.lossSum += pnl; }
    a.log.unshift({ t: Date.now(), sym, entry: pos.entry, exit: now, move, pnl, status: liq ? "liq" : win ? "win" : "loss" });
    delete a.positions[sym];
  }

  async function tick() {
    const a = acct.current, c = cfg.current;
    let any = false;
    const prices = await fetchPrices(PAIRS.map((p) => p.mint)).catch(() => ({}) as Record<string, number>);
    for (const p of PAIRS) {
      const candles = await candlesFor(p.mint);
      if (!candles) continue;
      const now = prices[p.mint];
      if (!now) continue; // no current price: nothing is bought or sold on an old one
      any = true;
      a.prices[p.sym] = now;
      const readings = analyzeMarket(candles);
      const bar = candles[candles.length - 1].t;
      const sig = readings[readings.length - 1].signal; // latest EMA 9 crossing signal (tested rule)
      // manage an open position
      const pos = a.positions[p.sym];
      if (pos) {
        const move = now / pos.entry - 1;
        if (move * pos.lev <= -1) close(p.sym, now);
        else if (c.quick && move - COST > 0) close(p.sym, now);
        else if (sig === "sell") close(p.sym, now);
        else if (move <= -c.stop / 100) close(p.sym, now);
      } else if (sig === "buy" && used.current[p.sym] !== bar) {
        used.current[p.sym] = bar; // one entry for each signal candle
        a.positions[p.sym] = { entry: now, margin: a.equity * (c.risk / 100), lev: c.lev };
      }
    }
    setStatus(any ? t("Працює. Свічки наживо.", "Running. Live candles.", "Работает. Свечи вживую.") : t("Чекаю дані ринку…", "Waiting for market data…", "Жду данные рынка…"));
    force((n) => n + 1);
  }

  useEffect(() => {
    if (!running) return;
    let on = true;
    void tick();
    const id = setInterval(() => { if (on) void tick(); }, 30_000);
    return () => { on = false; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const a = acct.current;
  const done = a.wins + a.lossN;
  const ret = a.equity / 1000 - 1;
  const pct = (x: number, d = 2) => (x > 0 ? "+" : "") + (x * 100).toFixed(d) + "%";
  const price = (x: number) => (x >= 1 ? x.toFixed(2) : x.toFixed(6));
  const control = (label: string, value: string, el: React.ReactNode) => (
    <div><label className="mb-1.5 block text-[12px] uppercase tracking-wide text-soft">{label} — <b className="text-ink">{value}</b></label>{el}</div>
  );

  return (
    <Page title={t("Бот із плечем", "Leverage bot", "Бот с плечом")}>
      <div className="mb-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[13.5px] font-semibold" style={{ borderColor: "var(--amber, #ffcf6a)", color: "var(--amber, #ffcf6a)", background: "rgba(255,207,106,.12)" }}>
        ⚠ {t("Сигнал входу — перевірене правило EMA 9. Плече і «закрити в плюсі» поверх нього — неперевірена зв'язка. Paper Trading, справжні свічки, працює поки сторінка відкрита.", "The entry signal is the tested EMA 9 rule. Leverage and close-at-first-profit on top of it are an untested combination. Paper Trading, real candles, runs only while this page is open.", "Сигнал входа — проверенное правило EMA 9. Плечо и «закрыть в плюсе» поверх него — непроверенная связка. Paper Trading, реальные свечи, работает пока страница открыта.")}
      </div>

      <section className="rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-4 text-[15px]">{t("Налаштування", "Settings", "Настройки")}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {control(t("Плече", "Leverage", "Плечо"), lev + "×", <input type="range" min={1} max={20} step={1} value={lev} onChange={(e) => setLev(+e.target.value)} className="w-full" />)}
          {control(t("Ризик на угоду", "Risk per trade", "Риск на сделку"), risk.toFixed(1) + "%", <input type="range" min={0.2} max={3} step={0.1} value={risk} onChange={(e) => setRisk(+e.target.value)} className="w-full" />)}
          {control(t("Стоп", "Stop", "Стоп"), stop.toFixed(1) + "%", <input type="range" min={1} max={8} step={0.5} value={stop} onChange={(e) => setStop(+e.target.value)} className="w-full" />)}
          <Switch checked={quick} onChange={setQuick} label={t("Закривати в плюсі", "Close at first profit", "Закрывать в плюсе")} hint={t("Перший плюс після комісій", "First profit after costs", "Первый плюс после комиссий")} />
        </div>
        <button type="button" onClick={() => setRunning((r) => !r)} className={cx("mt-4 min-h-11 rounded-lg px-6 font-bold", running ? "bg-loss text-black" : "bg-gain text-black")}>{running ? t("⏸ Стоп", "⏸ Stop", "⏸ Стоп") : t("▶ Старт", "▶ Start", "▶ Старт")}</button>
        <span className="ml-3 text-[13px] text-soft">{status}</span>
        <p className="mb-0 mt-3 text-[12.5px] text-mute">{t("Вхід у LONG, коли ціна перетинає EMA 9 вгору (RSI<70, обсяг вище середнього) — це перевірене правило. Витрати 0,25% з обороту (комісія+прослизання+фандинг). Плече множить прибуток і збиток; якщо збиток із плечем з'їдає маржу — ліквідація (вона у середньому збитку). Свічки 15 хв, оновлення щопівхвилини.", "Enter LONG when price crosses EMA 9 up (RSI<70, volume above average) — the tested rule. Costs 0.25% of turnover (fee+slippage+funding). Leverage multiplies gains and losses; if a leveraged loss eats the margin it is a liquidation (counted in the average loss). 15-minute candles, refreshed every 30 seconds.", "Вход в LONG, когда цена пересекает EMA 9 вверх (RSI<70, объём выше среднего) — проверенное правило. Затраты 0,25% с оборота. Плечо умножает прибыль и убыток; если убыток с плечом съедает маржу — ликвидация (в среднем убытке). Свечи 15 мин, обновление каждые 30 секунд.")}</p>
      </section>

      <section className="mt-4 rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-4 text-[15px]">{t("Рахунок", "Account", "Счёт")}</h2>
        <dl className="m-0 flex flex-wrap gap-x-7 gap-y-3">
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Баланс", "Balance", "Баланс")}</dt><dd className="num m-0 text-2xl font-bold">{usd(lang, a.equity)}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">Total Return</dt><dd className={cx("num m-0 text-2xl font-bold", tone(ret))}>{pct(ret)}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">Win Rate</dt><dd className="num m-0 text-xl font-bold">{done ? (a.wins / done * 100).toFixed(1) + "%" : "—"}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Сер. виграш", "Avg win", "Ср. выигрыш")}</dt><dd className="num m-0 text-xl font-bold text-gain">{a.wins ? usd(lang, a.winSum / a.wins) : "—"}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Сер. збиток", "Avg loss", "Ср. убыток")}</dt><dd className="num m-0 text-xl font-bold text-loss">{a.lossN ? usd(lang, a.lossSum / a.lossN) : "—"}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Ліквідацій", "Liquidations", "Ликвидаций")}</dt><dd className={cx("num m-0 text-xl font-bold", a.liqs ? "text-loss" : "text-soft")}>{a.liqs}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Закрито", "Closed", "Закрыто")}</dt><dd className="num m-0 text-xl font-bold">{done}</dd></div>
        </dl>
      </section>

      <section className="mt-4 rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-4 text-[15px]">{t("Відкриті позиції", "Open positions", "Открытые позиции")}</h2>
        <div className="overflow-x-auto"><table className="w-full text-left text-[13.5px]">
          <thead className="border-b border-line text-[11px] uppercase text-soft"><tr><th className="pb-2 pr-4">{t("Пара", "Pair", "Пара")}</th><th className="pb-2 pr-4">{t("Тип", "Type", "Тип")}</th><th className="pb-2 pr-4 text-right">{t("Вхід", "Entry", "Вход")}</th><th className="pb-2 pr-4 text-right">{t("Зараз", "Now", "Сейчас")}</th><th className="pb-2 pr-4 text-right">{t("Рух", "Move", "Движение")}</th><th className="pb-2 text-right">PnL $</th></tr></thead>
          <tbody>
            {Object.keys(a.positions).length === 0 ? <tr><td colSpan={6} className="py-6 text-mute">{t("Нема відкритих позицій.", "No open positions.", "Нет открытых позиций.")}</td></tr> :
              Object.entries(a.positions).map(([sym, pos]) => {
                const now = a.prices[sym] ?? pos.entry, move = now / pos.entry - 1, pnl = pos.margin * (move - COST) * pos.lev;
                return <tr key={sym} className="border-b border-line/60"><td className="py-2 pr-4">{sym}</td><td className="py-2 pr-4"><span className="rounded-full bg-violet/15 px-2 py-0.5 text-[11px] font-bold text-violet">LONG {pos.lev}×</span></td><td className="num py-2 pr-4 text-right">${price(pos.entry)}</td><td className="num py-2 pr-4 text-right">${price(now)}</td><td className={cx("num py-2 pr-4 text-right", tone(move))}>{pct(move)}</td><td className={cx("num py-2 text-right", tone(pnl))}>{usd(lang, pnl)}</td></tr>;
              })}
          </tbody>
        </table></div>
      </section>

      <section className="mt-4 rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-4 text-[15px]">{t("Журнал угод", "Trade log", "Журнал сделок")}</h2>
        <div className="overflow-x-auto"><table className="w-full text-left text-[13.5px]">
          <thead className="border-b border-line text-[11px] uppercase text-soft"><tr><th className="pb-2 pr-4">{t("Час", "Time", "Время")}</th><th className="pb-2 pr-4">{t("Пара", "Pair", "Пара")}</th><th className="pb-2 pr-4 text-right">{t("Вхід", "Entry", "Вход")}</th><th className="pb-2 pr-4 text-right">{t("Вихід", "Exit", "Выход")}</th><th className="pb-2 pr-4 text-right">{t("Рух", "Move", "Движение")}</th><th className="pb-2 pr-4 text-right">PnL $</th><th className="pb-2">{t("Статус", "Status", "Статус")}</th></tr></thead>
          <tbody>
            {a.log.length === 0 ? <tr><td colSpan={7} className="py-6 text-mute">{t("Ще нема закритих угод.", "No closed trades yet.", "Ещё нет закрытых сделок.")}</td></tr> :
              a.log.slice(0, 50).map((e, i) => (
                <tr key={i} className="border-b border-line/60">
                  <td className="num py-2 pr-4 text-mute">{new Date(e.t).toLocaleTimeString()}</td>
                  <td className="py-2 pr-4">{e.sym}</td>
                  <td className="num py-2 pr-4 text-right">${price(e.entry)}</td>
                  <td className="num py-2 pr-4 text-right">${price(e.exit)}</td>
                  <td className={cx("num py-2 pr-4 text-right", tone(e.move))}>{pct(e.move)}</td>
                  <td className={cx("num py-2 pr-4 text-right", tone(e.pnl))}>{usd(lang, e.pnl)}</td>
                  <td className="py-2"><span className={cx("rounded-full px-2 py-0.5 text-[11px] font-bold", e.status === "liq" ? "bg-amber-400/15 text-amber-300" : e.pnl > 0 ? "bg-gain/15 text-gain" : "bg-loss/15 text-loss")}>{e.status === "liq" ? t("Ліквідація", "Liquidation", "Ликвидация") : e.pnl > 0 ? "Win" : "Loss"}</span></td>
                </tr>
              ))}
          </tbody>
        </table></div>
      </section>
    </Page>
  );
}
