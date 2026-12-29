"use client";

import { useMemo, useState } from "react";
import { usd } from "@/lib/format";
import { useStore } from "./providers";
import { cx, Page, Switch, tone } from "./ui";

const COST = 0.0025; // round-trip as a fraction of the leveraged position: fee + slippage + funding

type Row = { i: number; pnl: number; bal: number; win: boolean };
type Sim = { curve: [number, number][]; rows: Row[]; ret: number; wr: number; avgWin: number; avgLoss: number; liqs: number; dd: number; bal: number };

function run(wr: number, rr: number, lev: number, n: number, riskPct: number, quick: boolean): Sim {
  let bal = 1000;
  const curve: [number, number][] = [[0, bal]];
  const rows: Row[] = [];
  let wins = 0, winSum = 0, lossN = 0, lossSum = 0, liqs = 0;
  for (let i = 0; i < n; i++) {
    const unit = bal * riskPct;
    let winProb = wr, reward = rr;
    if (quick) { winProb = Math.min(0.95, wr + 0.2 * (1 - wr)); reward = 0.35; } // catch first profit: more wins, tiny each
    const win = Math.random() < winProb; // no reroll, no forced outcome
    let pnl: number;
    if (win) { pnl = unit * reward * lev - unit * lev * COST; wins++; winSum += pnl; }
    else {
      let loss = unit * lev + unit * lev * COST;
      if (loss >= bal) { loss = bal; liqs++; } // liquidation: a leveraged loss can wipe the account
      pnl = -loss; lossN++; lossSum += pnl;
    }
    bal = Math.max(0, bal + pnl);
    curve.push([i + 1, bal]);
    rows.push({ i: i + 1, pnl, bal, win });
    if (bal <= 0) break;
  }
  const done = rows.length;
  let peak = -Infinity, dd = 0;
  for (const [, v] of curve) { peak = Math.max(peak, v); dd = Math.max(dd, (peak - v) / peak); }
  return { curve, rows, ret: bal / 1000 - 1, wr: wins / (done || 1), avgWin: wins ? winSum / wins : 0, avgLoss: lossN ? lossSum / lossN : 0, liqs, dd, bal };
}

function Line({ pts }: { pts: [number, number][] }) {
  const W = 960, H = 260, pad = 8;
  let min = Infinity, max = -Infinity;
  for (const [, v] of pts) { min = Math.min(min, v); max = Math.max(max, v); }
  const sx = (x: number) => pad + (x / (pts.length - 1 || 1)) * (W - 2 * pad);
  const sy = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (H - 2 * pad);
  const d = pts.map((p, i) => (i ? "L" : "M") + sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-auto w-full" aria-label="Equity curve">
      <path d={d} fill="none" stroke="#8b7cff" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="ml-2 inline-block rounded-md px-2 py-0.5 align-middle text-[11px] font-bold" style={{ background: "var(--amber, #ffcf6a)", color: "#0b0b12" }}>{children}</span>;
}

export function Simulator() {
  const { t, lang } = useStore();
  const [wr, setWr] = useState(55);
  const [rr, setRr] = useState(3);
  const [lev, setLev] = useState(3);
  const [n, setN] = useState(60);
  const [risk, setRisk] = useState(1);
  const [quick, setQuick] = useState(false);
  const [seed, setSeed] = useState(0); // bump to re-run

  // seed is read so the memo re-runs on "Re-run"
  const sim = useMemo(() => { void seed; return run(wr / 100, rr, lev, n, risk / 100, quick); }, [wr, rr, lev, n, risk, quick, seed]);

  const pct = (x: number, d = 2) => (x > 0 ? "+" : "") + (x * 100).toFixed(d) + "%";
  const SIM = t("СИМУЛЯЦІЯ", "SIMULATION", "СИМУЛЯЦИЯ");

  const control = (label: string, value: string, el: React.ReactNode) => (
    <div>
      <label className="mb-1.5 block text-[12px] uppercase tracking-wide text-soft">{label} — <b className="text-ink">{value}</b></label>
      {el}
    </div>
  );

  return (
    <Page title={t("Симулятор «що як»", "What-if simulator", "Симулятор «что если»")}>
      <div className="mb-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[13.5px] font-semibold" style={{ borderColor: "var(--amber, #ffcf6a)", color: "var(--amber, #ffcf6a)", background: "rgba(255,207,106,.12)" }}>
        ⚠ {t("Цифри вигадані з обраних припущень — це не результати бота і не прогноз.", "The figures are invented from the chosen assumptions — not the bot's results and not a forecast.", "Цифры выдуманы из выбранных допущений — это не результаты бота и не прогноз.")}
      </div>

      <section className="rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-1 text-[15px]">{t("Налаштування", "Settings", "Настройки")}</h2>
        <p className="mb-4 mt-0 text-[13.5px] text-soft">{t("Угоди тягнуться випадково з ваших чисел. Без накрученого мінімального прибутку і без перегенерації, доки не вийде плюс.", "Trades are drawn at random from your numbers. No forced minimum profit, no re-rolling until it turns positive.", "Сделки берутся случайно из ваших чисел. Без накрученной минимальной прибыли и без перегенерации, пока не выйдет плюс.")}</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {control("Win Rate", wr + "%", <input type="range" min={20} max={90} step={1} value={wr} onChange={(e) => setWr(+e.target.value)} className="w-full" />)}
          {control("Risk / Reward", "1 : " + rr.toFixed(1), <input type="range" min={0.5} max={5} step={0.1} value={rr} onChange={(e) => setRr(+e.target.value)} className="w-full" />)}
          {control(t("Плече", "Leverage", "Плечо"), lev + "×", <input type="range" min={1} max={20} step={1} value={lev} onChange={(e) => setLev(+e.target.value)} className="w-full" />)}
          {control(t("Кількість угод", "Trades", "Сделок"), String(n), <input type="range" min={10} max={300} step={5} value={n} onChange={(e) => setN(+e.target.value)} className="w-full" />)}
          {control(t("Ризик на угоду", "Risk per trade", "Риск на сделку"), risk.toFixed(1) + "%", <input type="range" min={0.2} max={3} step={0.1} value={risk} onChange={(e) => setRisk(+e.target.value)} className="w-full" />)}
          <Switch checked={quick} onChange={setQuick} label={t("Закривати одразу в плюсі", "Close at first profit", "Закрывать сразу в плюсе")} hint={t("Ловити перший плюс після комісій", "Catch the first profit after costs", "Ловить первый плюс после комиссий")} />
        </div>
        <button type="button" onClick={() => setSeed((s) => s + 1)} className="mt-4 min-h-10 rounded-lg bg-violet px-5 font-bold text-black">{t("Перегенерувати", "Re-run", "Перегенерировать")}</button>
        <p className="mb-0 mt-3 text-[12.5px] text-mute">{t("Витрати 0,25% з обороту на угоду (комісія + прослизання + фандинг), враховано до «плюса». Плече множить і прибуток, і збиток; якщо збиток із плечем з'їдає маржу — ліквідація (вона у середньому збитку). «Закривати в плюсі» піднімає Win Rate, але сума зазвичай гірша.", "Costs 0.25% of turnover per trade (fee + slippage + funding), counted before any profit. Leverage multiplies both gains and losses; if a leveraged loss eats the margin it is a liquidation (counted in the average loss). Closing at first profit raises the win rate but the total is usually worse.", "Затраты 0,25% с оборота на сделку (комиссия + проскальзывание + фандинг), учтены до «плюса». Плечо умножает и прибыль, и убыток; если убыток с плечом съедает маржу — ликвидация (она в среднем убытке). «Закрывать в плюсе» поднимает Win Rate, но сумма обычно хуже.")}</p>
      </section>

      <section className="mt-4 rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-4 text-[15px]">{t("Результат", "Result", "Результат")}<Badge>{SIM}</Badge></h2>
        <dl className="m-0 flex flex-wrap gap-x-7 gap-y-3">
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">Total Return <Badge>{t("вигадано", "invented", "выдумано")}</Badge></dt><dd className={cx("num m-0 text-2xl font-bold", tone(sim.ret))}>{pct(sim.ret)}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">Win Rate</dt><dd className="num m-0 text-2xl font-bold">{(sim.wr * 100).toFixed(1)}%</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Сер. виграш", "Avg win", "Ср. выигрыш")}</dt><dd className="num m-0 text-xl font-bold text-gain">{sim.avgWin ? usd(lang, sim.avgWin) : "—"}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Сер. збиток", "Avg loss", "Ср. убыток")}</dt><dd className="num m-0 text-xl font-bold text-loss">{sim.avgLoss ? usd(lang, sim.avgLoss) : "—"}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Ліквідацій", "Liquidations", "Ликвидаций")}</dt><dd className={cx("num m-0 text-xl font-bold", sim.liqs ? "text-loss" : "text-soft")}>{sim.liqs}</dd></div>
          <div><dt className="text-[12px] uppercase tracking-wide text-soft">{t("Кінцевий баланс", "Final balance", "Итоговый баланс")}</dt><dd className="num m-0 text-xl font-bold">{usd(lang, sim.bal)}</dd></div>
        </dl>
        <div className="relative mt-4">
          <Line pts={sim.curve} />
          <span className="pointer-events-none absolute left-2.5 top-2 rounded px-2 py-0.5 text-[11px] font-bold" style={{ background: "var(--amber, #ffcf6a)", color: "#0b0b12" }}>{SIM} — {t("вигадані дані", "invented data", "выдуманные данные")}</span>
        </div>
        <p className="mb-0 mt-2 text-[12.5px] text-mute">{t("Старт $1 000. Це не результати бота — лише те, що дають обрані припущення на випадкових угодах.", "Start $1,000. Not the bot's results — only what the chosen assumptions produce on random trades.", "Старт $1 000. Это не результаты бота — лишь то, что дают выбранные допущения на случайных сделках.")}</p>
      </section>

      <section className="mt-4 rounded-xl bg-panel p-4 sm:p-6">
        <h2 className="m-0 mb-4 text-[15px]">{t("Угоди", "Trades", "Сделки")}<Badge>{SIM}</Badge></h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]">
            <thead className="border-b border-line text-[11px] uppercase text-soft"><tr><th className="pb-2 pr-4">#</th><th className="pb-2 pr-4">{t("Пара", "Pair", "Пара")}</th><th className="pb-2 pr-4">{t("Тип", "Type", "Тип")}</th><th className="pb-2 pr-4 text-right">PnL $</th><th className="pb-2 pr-4 text-right">{t("Баланс", "Balance", "Баланс")}</th><th className="pb-2">{t("Статус", "Status", "Статус")}</th></tr></thead>
            <tbody>
              {sim.rows.slice(-40).reverse().map((r) => (
                <tr key={r.i} className="border-b border-line/60">
                  <td className="py-2 pr-4 num text-mute">{r.i}</td>
                  <td className="py-2 pr-4">{["SOL/USDC", "BONK/USDC", "JUP/USDC"][r.i % 3]}</td>
                  <td className="py-2 pr-4"><span className="rounded-full bg-violet/15 px-2 py-0.5 text-[11px] font-bold text-violet">LONG</span></td>
                  <td className={cx("num py-2 pr-4 text-right", tone(r.pnl))}>{(r.pnl < 0 ? "-$" : "$") + Math.abs(r.pnl).toFixed(2)}</td>
                  <td className="num py-2 pr-4 text-right">{usd(lang, r.bal)}</td>
                  <td className="py-2"><span className={cx("rounded-full px-2 py-0.5 text-[11px] font-bold", r.win ? "bg-gain/15 text-gain" : "bg-loss/15 text-loss")}>{r.win ? "Win" : "Loss"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Page>
  );
}
