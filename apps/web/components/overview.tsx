"use client";

import { Check, TrendingDown, TrendingUp, Wallet, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { View } from "@/lib/client/backend";
import { BrowserBackend } from "@/lib/client/market";
import { WALLET_ON } from "@/lib/flags";
import { dateTime, day, ends, num, price, short, signedPct, signedUsd, time, usd } from "@/lib/format";
import { byDay, byPair, exits, ladder, PERIODS, profit, type DaySum, type Period } from "@/lib/terminal/overview";
import { exitText, phaseText } from "@/lib/terminal/text";
import { useStore } from "./providers";
import { vaultValue } from "./tx-dialogs";
import { Button, buttonClass, cx, Num, tone } from "./ui";

const Panel = ({ title, note, children, className }: { title: string; note?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx("min-w-0 rounded-xl bg-panel p-4", className)}>
    <header className="mb-3 flex items-baseline justify-between gap-3 text-[15px]"><h2 className="m-0 font-sans text-[15px] font-semibold tracking-normal text-soft">{title}</h2>{note && <span className="num text-right text-mute">{note}</span>}</header>
    {children}
  </section>
);

/** A steady colour per token, so the same pair is recognised across the lists. */
const TILES = ["#6c4ddb", "#a34e2a", "#2f65ac", "#8a3d6b", "#4b5a8f", "#7a5a1e"];
const Badge = ({ mint, sym }: { mint: string; sym: string }) => (
  <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-lg text-[15px] font-bold text-white" style={{ background: TILES[[...mint].reduce((a, c) => a + c.charCodeAt(0), 0) % TILES.length] }}>{sym.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase() || "?"}</span>
);

function ProfitCurve({ points }: { points: { t: number; v: number }[] }) {
  const { t, lang } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const h = 190;
  const n = points.length;
  if (n < 2) return <div ref={box} className="grid h-[190px] place-items-center text-center text-mute">{t("Крива з'явиться після перших циклів бота.", "The curve appears after the bot's first cycles.", "Кривая появится после первых циклов бота.")}</div>;
  const vs = points.map((p) => p.v);
  const lo = Math.min(...vs, 0);
  const span = Math.max(...vs, 0) - lo || 1;
  const wide = points[n - 1].t - points[0].t || 1;
  const x = (i: number) => 5 + ((points[i].t - points[0].t) / wide) * (w - 10);
  const y = (v: number) => 10 + (1 - (v - lo) / span) * (h - 42);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
  const at = hover === null ? null : Math.min(hover, n - 1);
  const move = (px: number) => {
    const when = points[0].t + ((px - 5) / (w - 10)) * wide;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(points[i].t - when) < Math.abs(points[best].t - when)) best = i;
    setHover(best);
  };
  return (
    <div ref={box} className="relative h-[190px] touch-pan-y" onPointerMove={(e) => move(e.clientX - box.current!.getBoundingClientRect().left)} onPointerLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${t("Прибуток і збиток", "Profit and loss", "Прибыль и убыток")}: ${signedUsd(lang, vs[0])} → ${signedUsd(lang, vs[n - 1])}`}>
          <defs>
            <linearGradient id="pl-line" gradientUnits="userSpaceOnUse" x1="0" x2={w}><stop stopColor="#a084ff" /><stop offset="1" stopColor="#ffb48c" /></linearGradient>
            <linearGradient id="pl-fill" x2="0" y2="1"><stop stopColor="#a084ff" stopOpacity=".28" /><stop offset="1" stopColor="#a084ff" stopOpacity="0" /></linearGradient>
          </defs>
          <path d={`${path}L${x(n - 1)} ${h - 24}L${x(0)} ${h - 24}Z`} fill="url(#pl-fill)" />
          <path d={`M5 ${y(0)}H${w - 5}`} stroke="#988b9f" strokeDasharray="4 4" />
          <text x={w - 5} y={y(0) < 26 ? y(0) + 15 : y(0) - 5} textAnchor="end" className="num fill-mute text-[13px]">$0</text>
          <path d={path} fill="none" stroke="url(#pl-line)" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx={x(at ?? n - 1)} cy={y(vs[at ?? n - 1])} r="5" fill={at === null ? "#ffb48c" : "#f3eae0"} stroke="#1b1524" strokeWidth="2" />
          <text x={5} y={h - 4} className="fill-mute text-[13px]">{ends(lang, points[0].t, points[n - 1].t)[0]}</text>
          <text x={w - 5} y={h - 4} textAnchor="end" className="fill-mute text-[13px]">{ends(lang, points[0].t, points[n - 1].t)[1]}</text>
        </svg>
      )}
      {at !== null && w > 0 && <div className="num pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-line bg-raised px-3 py-1.5 text-[15px]" style={{ left: Math.max(0, Math.min(w - 150, x(at) > w / 2 ? x(at) - 160 : x(at) + 12)) }}><div className="text-mute">{dateTime(lang, points[at].t)}</div><b className={tone(vs[at])}>{signedUsd(lang, vs[at])}</b></div>}
    </div>
  );
}

const SLICES = ["#a084ff", "#d97f4e", "#4a90e0", "#988b9f"];
function Donut({ parts, middle, size = 132, thick = 22 }: { parts: { n: number; color: string }[]; middle?: ReactNode; size?: number; thick?: number }) {
  const total = parts.reduce((a, p) => a + p.n, 0) || 1;
  const r = (size - thick) / 2;
  const c = 2 * Math.PI * r;
  const gap = parts.filter((p) => p.n > 0).length > 1 ? 2 : 0;
  let done = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#271f32" strokeWidth={thick} />
        {parts.map((p) => { const len = (p.n / total) * c; const el = <circle key={p.color} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={thick} strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-done} />; done += len; return el; })}
      </svg>
      {middle && <div className="absolute inset-0 grid place-content-center text-center leading-tight">{middle}</div>}
    </div>
  );
}

/** Bars around a zero line for daily profit, or stacked up from the bottom for trade counts. */
function DayBars({ days, kind }: { days: DaySum[]; kind: "pnl" | "count" }) {
  const { t, lang } = useStore();
  const up = Math.max(...days.map((d) => (kind === "pnl" ? d.pnl : d.won + d.lost)), 0);
  const down = kind === "pnl" ? Math.max(...days.map((d) => -d.pnl), 0) : 0;
  const all = up + down || 1;
  const share = (n: number) => `${(Math.abs(n) / all) * 100}%`;
  return (
    <ul className="m-0 flex list-none gap-1.5 p-0">
      {days.map((d) => {
        const text = kind === "pnl" ? signedUsd(lang, d.pnl) : t(`${d.won} з прибутком, ${d.lost} зі збитком`, `${d.won} up, ${d.lost} down`, `${d.won} в плюс, ${d.lost} в минус`);
        return (
          <li key={d.t} tabIndex={0} aria-label={`${day(lang, d.t)}: ${text}`} className="group relative min-w-0 flex-1 rounded-sm">
            <div className={cx("relative rounded-sm bg-raised/50 group-hover:bg-raised", kind === "pnl" ? "h-[144px]" : "h-[108px]")}>
              {kind === "pnl" ? (
                <>
                  <span className="absolute inset-x-0 h-px bg-mute" style={{ top: share(up) }} />
                  {d.pnl !== 0 && <span className={cx("absolute inset-x-[12%]", d.pnl > 0 ? "rounded-t-[4px] bg-gain" : "rounded-b-[4px] bg-loss")} style={{ height: `max(2px, ${share(d.pnl)})`, ...(d.pnl > 0 ? { bottom: share(down) } : { top: share(up) }) }} />}
                </>
              ) : (
                <div className="absolute inset-x-[12%] bottom-0 flex h-full flex-col justify-end gap-0.5">
                  {d.lost > 0 && <span className="rounded-t-[4px] bg-loss" style={{ height: share(d.lost) }} />}
                  {d.won > 0 && <span className={cx("bg-gain", !d.lost && "rounded-t-[4px]")} style={{ height: share(d.won) }} />}
                </div>
              )}
            </div>
            <span className="num mt-1 block text-center text-sm text-mute">{new Date(d.t).getDate()}</span>
            <span className="num pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-raised px-2.5 py-1 text-[15px] group-hover:block group-focus-visible:block">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ConnectCard() {
  const { t, lang, linked, setPanel } = useStore();
  if (!WALLET_ON) return null;
  if (linked)
    return (
      <button type="button" onClick={() => setPanel("wallet")} className="flex min-h-16 w-full items-center gap-4 rounded-xl bg-panel px-4 text-left hover:bg-raised">
        <Wallet className="shrink-0 text-gain" aria-hidden /><span className="min-w-0 flex-1"><b className="block">{linked.wallet.name} {t("підключено", "connected", "подключён")}</b><span className="num text-soft">{short(linked.address)}</span></span>
        <span className="num text-right font-semibold">{linked.balance ? <>{num(lang, linked.balance.SOL, 3)} SOL<span className="block font-normal text-soft">{num(lang, linked.balance.USDC)} USDC</span></> : linked.failed ? t("Баланс недоступний", "Balance unavailable", "Баланс недоступен") : "…"}</span>
      </button>
    );
  return (
    <button type="button" onClick={() => setPanel("wallet")} className={buttonClass("primary", "min-h-16 w-full !justify-start gap-4 !rounded-xl !px-4 text-left")}>
      <Wallet className="shrink-0" aria-hidden /><span><b className="block text-lg leading-tight">{t("Підключити гаманець", "Connect wallet", "Подключить кошелёк")}</b><span className="font-normal">{t("Один дотик у Phantom. Кошти лишаються у вас", "One tap in Phantom. Your funds stay with you", "Одно касание в Phantom. Средства остаются у вас")}</span></span>
    </button>
  );
}

function Ladder({ view }: { view: View }) {
  const { t, lang } = useStore();
  const [at, setAt] = useState(0);
  const { positions } = view.state;
  const p = positions[Math.min(at, positions.length - 1)];
  if (!p) return <Panel title={t("Драбина ціни", "Price ladder", "Лестница цены")}><p className="m-0 text-mute">{t("Відкритих угод немає. Тут з'являться ціль, вхід і стоп наступної.", "No open trades. The next one will show its target, entry and stop here.", "Открытых сделок нет. Здесь появятся цель, вход и стоп следующей.")}</p></Panel>;
  const now = view.rows.find((r) => r.mint === p.mint)?.price ?? p.entry;
  const pnl = p.units * now - p.cost;
  const name = { take: t("ціль", "target", "цель"), entry: t("вхід", "entry", "вход"), stop: t("стоп", "stop", "стоп") };
  const ink = { take: "text-gain", entry: "text-violet", stop: "text-loss" };
  return (
    <Panel title={t("Драбина ціни", "Price ladder", "Лестница цены")} note={positions.length > 1 ? <button type="button" onClick={() => setAt((at + 1) % positions.length)} className="-my-2 min-h-10 font-semibold text-violet hover:text-ink">{t("Наступна угода", "Next trade", "Следующая сделка")} {Math.min(at, positions.length - 1) + 1}/{positions.length}</button> : undefined}>
      <p className="num mb-2 mt-0 flex justify-between gap-3 text-lg font-bold"><span className="truncate">{p.sym}</span><span className={tone(pnl)}>{signedUsd(lang, pnl)}</span></p>
      <ol className="num m-0 list-none p-0 text-[15px]">
        {ladder(p, now).map((r, i) => (
          <li key={i} className={cx("flex justify-between gap-3 rounded px-2 py-[3px]", r.now && (pnl >= 0 ? "bg-gain-deep" : "bg-loss-deep"))}>
            <span className={r.mark ? cx("font-semibold", ink[r.mark]) : r.now ? "text-ink" : "text-mute"}>{price(lang, r.price)}</span>
            <span><span className={r.mark ? ink[r.mark] : undefined}>{r.mark && name[r.mark]}</span>{r.now && <b className="ml-3">{t("зараз", "now", "сейчас")} {price(lang, now)}</b>}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function Overview() {
  const { t, lang, view, act, backend, setPanel, setPick, setTab, setRadar } = useStore();
  const [period, setPeriod] = useState<Period>("all");
  const v = view!;
  const { closed, equity, net, vault, running, decisions } = v.state;
  const value = vaultValue(v);
  const { points, gain, share } = profit(equity, period, v.now, value, net);
  const wins = closed.filter((c) => c.pnl > 0).length;
  const first = equity[0]?.t;
  const days = byDay(closed, v.now, 7);
  const why = exits(closed).map((x, i) => ({ ...x, color: x.reason ? SLICES[i] : SLICES[3] }));
  const pairs = byPair(closed);
  const most = Math.max(...pairs.map((p) => Math.abs(p.pnl)), 1);
  const log = decisions.filter((d) => d.outcome === "opened" || d.outcome === "closed").slice(0, 6);
  const names: Record<Period, string> = { day: t("1Д", "1D", "1Д"), week: t("1Т", "1W", "1Н"), month: t("1М", "1M", "1М"), all: t("Усе", "All", "Всё") };
  const show = (mint: string) => (setPick(mint), setTab("chart"), setRadar(false));
  const none = <p className="m-0 text-mute">{t("Закритих угод ще немає.", "No closed trades yet.", "Закрытых сделок пока нет.")}</p>;
  const tile = (label: string, x: ReactNode, side?: ReactNode) => <section className="flex min-w-0 items-center justify-between gap-2 rounded-xl bg-panel p-4"><div className="min-w-0"><h2 className="m-0 font-sans text-[15px] font-semibold tracking-normal text-soft">{label}</h2><p className="num display m-0 mt-1 text-xl">{x}</p></div>{side}</section>;

  return (
    <div className="mx-auto grid max-w-[1320px] grid-cols-1 gap-4 px-3 pb-28 pt-5 sm:px-5 wide:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] wide:pb-10">
      <div className="grid min-w-0 grid-cols-1 content-start gap-4">
        <header className="flex items-center gap-4">
          <span aria-hidden className="size-[68px] shrink-0 rounded-full" style={{ background: "radial-gradient(circle at 68% 74%, #ffb48c 0 12%, transparent 46%), linear-gradient(150deg, #a084ff, #6c4ddb 55%, #2b2150)" }} />
          <div className="min-w-0"><h1 className="m-0 text-2xl leading-tight">AI Trading Bot</h1><p className="m-0 mt-1 text-soft">{first ? `${t("Торгує з", "Trading since", "Торгует с")} ${dateTime(lang, first)}` : t("Ще не торгував", "Has not traded yet", "Ещё не торговал")} · {phaseText(t, v.phase)}</p></div>
        </header>
        <ConnectCard />
        <section className="rounded-xl bg-panel p-4" aria-label={t("Прибуток і збиток", "Profit and loss", "Прибыль и убыток")}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="m-0 flex items-center gap-2 font-sans text-base font-semibold tracking-normal text-soft">{gain < 0 ? <TrendingDown size={18} className="text-loss" aria-hidden /> : <TrendingUp size={18} className="text-gain" aria-hidden />}{t("Прибуток і збиток", "Profit and loss", "Прибыль и убыток")}</h2>
            <div role="group" aria-label={t("Період", "Period", "Период")} className="-mr-1 flex">{PERIODS.map((p) => <button key={p} type="button" aria-pressed={p === period} onClick={() => setPeriod(p)} className={cx("min-h-10 min-w-11 rounded-md px-2 font-semibold", p === period ? "bg-violet-deep text-violet" : "text-mute hover:text-ink")}>{names[p]}</button>)}</div>
          </div>
          <p className="display m-0 mt-1 text-[clamp(32px,4.6vw,50px)] font-medium leading-tight" data-testid="profit"><Num value={gain} format={(n) => signedUsd(lang, n)} className={tone(gain)} /></p>
          <p className="num m-0 mb-3 text-soft"><b className={tone(share)}>{signedPct(lang, share)}</b> · {t("у сейфі", "in the vault", "в сейфе")} {usd(lang, value)} · {t("гроші віртуальні", "virtual money", "деньги виртуальные")}</p>
          {vault ? <ProfitCurve points={points} /> : backend instanceof BrowserBackend ? <Button onClick={() => setPanel("start")}>{t("Вибрати суму і запустити", "Choose a sum and start", "Выбрать сумму и запустить")}</Button> : <Button onClick={() => setPanel("deposit")}>{t("Поповнити сейф", "Fund the vault", "Пополнить сейф")}</Button>}
          {vault && !running && <Button className="mt-3 w-full" onClick={() => void act({ type: "run", on: true })}>{t("Запустити бота", "Start the bot", "Запустить бота")}</Button>}
        </section>
        <section aria-label={t("Закриті угоди", "Closed trades", "Закрытые сделки")}>
          <header className="mb-2 flex items-baseline justify-between px-1"><h2 className="m-0 text-lg">{t("Закриті угоди", "Closed trades", "Закрытые сделки")}</h2><Link href="/history" className="flex min-h-10 items-center font-semibold text-violet no-underline hover:text-ink">{t("Уся історія", "Full history", "Вся история")}</Link></header>
          {closed.length ? (
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
              {closed.slice(0, 6).map((c) => (
                <li key={c.id + c.closedAt}>
                  <Link href="/terminal" onClick={() => show(c.mint)} className="flex items-center gap-3 rounded-xl bg-panel p-3 text-ink no-underline hover:bg-raised">
                    <Badge mint={c.mint} sym={c.sym} />
                    <span className="min-w-0 flex-1"><b className="block truncate text-lg leading-tight">{c.sym}</b><span className="flex items-center gap-1.5 text-soft">{c.pnl > 0 ? <Check size={16} className="shrink-0 text-gain" aria-hidden /> : <X size={16} className="shrink-0 text-loss" aria-hidden />}<span className="truncate">{dateTime(lang, c.closedAt)} · {exitText(t, c.reason)}</span></span></span>
                    <span className="num shrink-0 text-right"><b className="block text-lg leading-tight">{usd(lang, c.proceeds)}</b><span className={cx("font-semibold", tone(c.pnl))}>{signedUsd(lang, c.pnl)} ({signedPct(lang, c.pnl / c.cost, 1)})</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <div className="rounded-xl bg-panel p-4">{none}</div>}
          <p className="mb-0 mt-1 flex flex-wrap items-center gap-x-1.5 px-1 text-mute">{t("Один рахунок нічого не доводить.", "Want more data?", "Хотите больше данных?")} <Link href="/results" className="flex min-h-10 items-center font-semibold text-violet no-underline hover:text-ink">{t("Перевірка на минулих тижнях", "Test on past weeks", "Проверка на прошлых неделях")}</Link></p>
        </section>
      </div>

      <div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:grid-cols-6">
        <section className="num flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-1 sm:col-span-6">
          <div><h2 className="m-0 font-sans text-base font-semibold tracking-normal text-soft">{t("Закрито угод", "Trades closed", "Закрыто сделок")}</h2><p className="display m-0 text-[clamp(40px,5vw,60px)] leading-none">{num(lang, closed.length)}</p></div>
          <div className="flex gap-7"><p className="m-0"><span className="block text-soft">{t("З прибутком", "Winning", "В плюс")}</span><b className="display text-2xl font-medium text-gain">{wins}</b></p><p className="m-0"><span className="block text-soft">{t("Зі збитком", "Down", "В минус")}</span><b className="display text-2xl font-medium text-loss">{closed.length - wins}</b></p></div>
        </section>
        <Panel className="sm:col-span-3" title={t("Чому закрились угоди", "Why trades closed", "Почему закрылись сделки")}>
          {closed.length ? (
            <div className="flex items-center gap-4">
              <Donut parts={why} middle={<><b className="num text-xl">{Math.round((why[0].n / closed.length) * 100)}%</b><span className="max-w-20 text-[13px] text-soft">{why[0].reason && exitText(t, why[0].reason)}</span></>} />
              <ul className="m-0 grid min-w-0 list-none gap-1.5 p-0">{why.map((x) => <li key={x.color} className="flex gap-2 leading-tight"><span className="mt-1 size-2.5 shrink-0 rounded-sm" style={{ background: x.color }} /><span className="min-w-0"><span className="block text-[15px] text-soft">{x.reason ? exitText(t, x.reason) : t("Інше", "Other", "Другое")}</span><b className="num">{x.n}</b></span></li>)}</ul>
            </div>
          ) : none}
        </Panel>
        <Panel className="sm:col-span-3" title={t("Результат за день", "Result by day", "Результат по дням")} note={t("закриті угоди", "closed trades", "закрытые сделки")}><DayBars days={days} kind="pnl" /></Panel>
        <div className="sm:col-span-3"><Ladder view={v} /></div>
        <div className="grid min-w-0 grid-cols-1 content-start gap-4 sm:col-span-3">
          <Panel title={t("Угод за день", "Trades by day", "Сделок по дням")} note={<><span className="text-gain">{t("прибуток", "win", "плюс")}</span> / <span className="text-loss">{t("збиток", "down", "минус")}</span></>}><DayBars days={days} kind="count" /></Panel>
          <Panel title={t("Найбільше вплинули", "Biggest effect", "Больше всего повлияли")} note={t("сума угод", "sum of trades", "сумма сделок")}>
            {pairs.length ? <ul className="num m-0 grid list-none gap-2 p-0">{pairs.map((p) => <li key={p.mint} className="grid grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-3"><b className="truncate">{p.sym}</b><span className="h-2 rounded-full bg-raised"><span className={cx("block h-full rounded-full", p.pnl > 0 ? "bg-gain" : "bg-loss")} style={{ width: `${(Math.abs(p.pnl) / most) * 100}%` }} /></span><span className={cx("text-right font-semibold", tone(p.pnl))}>{signedUsd(lang, p.pnl)}</span></li>)}</ul> : none}
          </Panel>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:col-span-6 sm:grid-cols-3">
          {tile(t("Пар під наглядом", "Pairs watched", "Пар под наблюдением"), num(lang, v.rows.length))}
          {tile(t("Відкрито зараз", "Open now", "Открыто сейчас"), `${v.state.positions.length} ${t("з", "of", "из")} ${v.state.limits.maxPositions}`)}
          <div className="col-span-2 grid sm:col-span-1">{tile(t("Прибуткових", "Win rate", "Доля прибыльных"), closed.length ? `${Math.round((wins / closed.length) * 100)}%` : "–", <Donut size={48} thick={9} parts={[{ n: wins, color: "#3ddc97" }, { n: closed.length - wins, color: "#ff6480" }]} />)}</div>
        </div>
        <Panel className="sm:col-span-6" title={t("Журнал", "Log", "Журнал")} note={t("останні купівлі та рішення продати", "latest buys and decisions to sell", "последние покупки и решения продать")}>
          {log.length ? <ul className="num m-0 list-none divide-y divide-line p-0 text-[15px]">{log.map((d) => <li key={d.id} className="grid grid-cols-[46px_68px_minmax(0,1fr)_auto] gap-2 py-1.5"><span className="text-mute">{time(lang, d.t)}</span><b className={d.outcome === "opened" ? "text-gain" : "text-loss"}>{d.outcome === "opened" ? t("КУПИВ", "BUY", "КУПИЛ") : t("ПРОДАВ", "SELL", "ПРОДАЛ")}</b><span className="truncate">{d.sym}</span><span className="text-warn">{d.entry > 0 ? price(lang, d.entry) : ""}{d.outcome === "opened" && <span className="text-soft"> · {usd(lang, d.sizeUsd, 0)}</span>}</span></li>)}</ul> : <p className="m-0 text-mute">{t("Купівель ще не було.", "No buys yet.", "Покупок пока не было.")}</p>}
        </Panel>
      </div>
    </div>
  );
}
