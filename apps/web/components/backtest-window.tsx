"use client";

import { useRef, useState } from "react";
import { signedPct, usd, utcDay, utcTime } from "@/lib/format";
import { useStore } from "./providers";
import { cx, tone } from "./ui";

export type WindowTrade = {
  sym: string; side: "long" | "short"; openedAt: number; closedAt: number;
  entry: number; exit: number; units: number; cost: number; fees: number;
  pnl: number; pnlPct: number; reason: string; strategy: string; open: boolean;
};
export type WindowDay = { t: number; to: number; pnl: number; hold: number; value: number; opened: number; closed: number; openAtEnd: number };
/** One backtest run over the window: its equity curve, trades and daily rollup. */
export type WindowRun = {
  start: number; from: number; to: number; end: number; ret: number; longs: number; shorts: number;
  curve: { t: number; bot: number; hold: number }[];
  trades: WindowTrade[];
  days: WindowDay[];
};
/** The window run twice: longs only (the published rule) and longs + the mirror short rule. */
export type WindowPair = { made: number; start: number; from: number; to: number; longsOnly: WindowRun; combined: WindowRun };

const px = (x: number) => (x >= 1 ? x.toFixed(3) : x >= 0.001 ? x.toFixed(5) : x.toPrecision(3));

/** Equity curve over time. `benchmark` adds the buy-and-hold SOL line; `sim` marks the data as invented. */
export function BalanceChart({ data, sim = false, benchmark = true }: { data: WindowRun; sim?: boolean; benchmark?: boolean }) {
  const { t, lang } = useStore();
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const c = data.curve;

  const W = 1000, H = 300, L = 62, R = 14, T = 14, B = 34;
  const t0 = c[0].t, t1 = c[c.length - 1].t;
  const vals = benchmark ? c.flatMap((p) => [p.bot, p.hold]) : c.map((p) => p.bot);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
  const X = (tt: number) => L + ((tt - t0) / (t1 - t0 || 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const line = (key: "bot" | "hold") => c.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p[key]).toFixed(1)}`).join(" ");
  const area = `${line("bot")} L${X(t1).toFixed(1)} ${Y(lo).toFixed(1)} L${X(t0).toFixed(1)} ${Y(lo).toFixed(1)} Z`;

  const yTicks = 4;
  const yVals = Array.from({ length: yTicks + 1 }, (_, i) => lo + ((hi - lo) * i) / yTicks);
  // one x label per UTC day
  const DAY = 86_400_000;
  const dayStart = Math.ceil(t0 / DAY) * DAY;
  const xDays: number[] = [];
  for (let d = dayStart; d <= t1; d += DAY) xDays.push(d);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svgRef.current?.getBoundingClientRect(); if (!r) return;
    const vx = ((e.clientX - r.left) / r.width) * W;
    const tt = t0 + ((vx - L) / (W - L - R)) * (t1 - t0);
    let best = 0, bd = Infinity;
    for (let i = 0; i < c.length; i++) { const dd = Math.abs(c[i].t - tt); if (dd < bd) { bd = dd; best = i; } }
    setHover(best);
  };

  const hp = hover != null ? c[hover] : null;

  return (
    <div className="relative">
      {sim && (
        <span className="absolute right-0 top-0 z-10 rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
          {t("Симуляція · вигадано", "Simulation · invented", "Симуляция · выдумано")}
        </span>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px]">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-[3px] w-5 rounded bg-violet-strong" />{t("Бот", "The bot", "Бот")}</span>
        {benchmark && <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0 w-5 border-t-2 border-dashed border-soft" />{t("Купити й тримати SOL", "Buy & hold SOL", "Купить и держать SOL")}</span>}
      </div>

      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" style={{ height: "auto" }} role="img"
        aria-label={t("Баланс у часі", "Balance over time", "Баланс во времени")}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="botfill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" className="text-violet-strong" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" className="text-violet-strong" />
          </linearGradient>
        </defs>
        {/* grid + y labels */}
        {yVals.map((v, i) => (
          <g key={i} className="text-line">
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeWidth={1} opacity={0.5} />
            <text x={L - 8} y={Y(v) + 4} textAnchor="end" className="fill-soft text-[12px]">{usd(lang, v)}</text>
          </g>
        ))}
        {/* x day labels */}
        {xDays.map((d, i) => (
          <text key={i} x={X(d)} y={H - 10} textAnchor="middle" className="fill-soft text-[12px]">{utcDay(lang, d)}</text>
        ))}
        {/* start baseline */}
        <line x1={L} x2={W - R} y1={Y(data.start)} y2={Y(data.start)} className="text-mute" stroke="currentColor" strokeWidth={1} strokeDasharray="2 3" opacity={0.7} />
        {/* areas + lines */}
        <path d={area} fill="url(#botfill)" className="text-violet-strong" />
        {benchmark && <path d={line("hold")} fill="none" stroke="currentColor" strokeWidth={1.75} strokeDasharray="4 4" className="text-soft" />}
        <path d={line("bot")} fill="none" stroke="currentColor" strokeWidth={2.25} className="text-violet-strong" strokeLinejoin="round" />
        {/* hover crosshair */}
        {hp && (
          <g>
            <line x1={X(hp.t)} x2={X(hp.t)} y1={T} y2={H - B} className="text-mute" stroke="currentColor" strokeWidth={1} />
            <circle cx={X(hp.t)} cy={Y(hp.bot)} r={4} className="fill-violet-strong" />
            {benchmark && <circle cx={X(hp.t)} cy={Y(hp.hold)} r={3} className="fill-soft" />}
          </g>
        )}
      </svg>

      {hp && (
        <div className="pointer-events-none absolute top-8 z-10 -translate-x-1/2 rounded-lg border border-line bg-raised px-3 py-2 text-[12.5px] shadow-lg"
          style={{ left: `${(X(hp.t) / W) * 100}%` }}>
          <div className="num mb-1 text-soft">{utcTime(lang, hp.t)}</div>
          <div className="num flex items-center gap-1.5"><span className="inline-block h-[3px] w-3 rounded bg-violet-strong" />{t("Бот", "Bot", "Бот")} <b className="ml-auto">{usd(lang, hp.bot)}</b></div>
          {benchmark && <div className="num flex items-center gap-1.5"><span className="inline-block h-0 w-3 border-t-2 border-dashed border-soft" />SOL <b className="ml-auto">{usd(lang, hp.hold)}</b></div>}
        </div>
      )}
    </div>
  );
}

/** A list of trades. With `sim`, the header is marked as invented figures. */
export function Trades({ trades, sim = false }: { trades: WindowTrade[]; sim?: boolean }) {
  const { t, lang } = useStore();
  const Th = ({ children, right }: { children: React.ReactNode; right?: boolean }) => (
    <th className={cx("whitespace-nowrap pb-2 pr-4 font-semibold", right && "text-right")}>{children}</th>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-[13px]">
        <thead className="border-b border-line text-[11px] uppercase tracking-wide text-soft">
          {sim && (
            <tr>
              <th colSpan={11} className="pb-1 text-left text-[11px] font-bold uppercase tracking-wide text-amber-300">
                {t("Симуляція — вигадані угоди, не результат бота", "Simulation — invented trades, not the bot's results", "Симуляция — выдуманные сделки, не результат бота")}
              </th>
            </tr>
          )}
          <tr>
            <Th>{t("Пара", "Pair", "Пара")}</Th>
            <Th>{t("Бік", "Side", "Сторона")}</Th>
            <Th>{t("Відкрито", "Opened", "Открыто")}</Th>
            <Th>{t("Закрито", "Closed", "Закрыто")}</Th>
            <Th right>{t("Вхід", "Entry", "Вход")}</Th>
            <Th right>{t("Вихід", "Exit", "Выход")}</Th>
            <Th right>{t("Розмір", "Size", "Размер")}</Th>
            <Th right>{t("Комісії", "Fees", "Комиссии")}</Th>
            <Th right>PnL $</Th>
            <Th right>PnL %</Th>
            <Th>{t("Підсумок", "Result", "Итог")}</Th>
          </tr>
        </thead>
        <tbody>
          {trades.map((tr, i) => (
            <tr key={i} className="border-b border-line/60">
              <td className="py-2.5 pr-4 font-semibold text-ink">{tr.sym}</td>
              <td className="py-2.5 pr-4"><span className={cx("rounded-full px-2 py-0.5 text-[11px] font-bold", tr.side === "long" ? "bg-violet/15 text-violet" : "bg-loss/15 text-loss")}>{tr.side === "long" ? t("Лонг", "Long", "Лонг") : t("Шорт", "Short", "Шорт")}</span></td>
              <td className="num py-2.5 pr-4 whitespace-nowrap text-soft">{utcTime(lang, tr.openedAt)}</td>
              <td className="num py-2.5 pr-4 whitespace-nowrap text-soft">{utcTime(lang, tr.closedAt)}</td>
              <td className="num py-2.5 pr-4 text-right">${px(tr.entry)}</td>
              <td className="num py-2.5 pr-4 text-right">${px(tr.exit)}</td>
              <td className="num py-2.5 pr-4 text-right text-soft">{usd(lang, tr.cost)}</td>
              <td className="num py-2.5 pr-4 text-right text-soft">{usd(lang, tr.fees)}</td>
              <td className={cx("num py-2.5 pr-4 text-right font-bold", tone(tr.pnl))}>{usd(lang, tr.pnl)}</td>
              <td className={cx("num py-2.5 pr-4 text-right font-bold", tone(tr.pnl))}>{signedPct(lang, tr.pnlPct)}</td>
              <td className="py-2.5">
                {tr.open
                  ? <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">{t("Відкрита", "Open", "Открыта")}</span>
                  : <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-bold", tr.pnl > 0 ? "bg-gain/15 text-gain" : "bg-loss/15 text-loss")}>{tr.pnl > 0 ? "Win" : "Loss"}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mb-0 mt-3 text-[12.5px] text-mute">
        {t(
          "«Відкрита» — позиція ще була відкрита в кінці вікна; показана за ринковою ціною на той момент, без комісії за вихід. Розмір — сума входу в $.",
          "“Open” means the position was still open at the end of the window; shown at the market price then, without an exit fee. Size is the entry amount in $.",
          "«Открыта» — позиция ещё была открыта в конце окна; показана по рыночной цене на тот момент, без комиссии за выход. Размер — сумма входа в $."
        )}
      </p>
    </div>
  );
}
