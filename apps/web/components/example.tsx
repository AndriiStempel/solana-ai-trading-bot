"use client";

import { useMemo } from "react";
import { signedPct, usd, utcDay } from "@/lib/format";
import { BalanceChart, Trades, type WindowDay, type WindowRun, type WindowTrade } from "./backtest-window";
import { useStore } from "./providers";
import { cx, Page, tone } from "./ui";

/* =========================================================================
   ПРИКЛАД / SIMULATION — вигадані дані, НЕ результат бота.
   Результат ОБРАНО заздалегідь: $100 → ~$438 за 8 днів (+338%).
   Усі цифри (рух ціни, розмір, плече, комісії, PnL у $ і %, стовпчики
   за днями, лінія балансу й підсумок) рахуються з ОДНИХ і тих самих
   згенерованих угод і масштабуються одним коефіцієнтом так, щоб баланс
   точно зійшовся на цілі. Тож усе збігається між собою.
   Перевірка на справжніх минулих цінах — нижче на цій самій сторінці.
   ========================================================================= */

// Детермінований генератор (mulberry32) — один seed дає той самий прогін.
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Параметри прикладу (вигадані). Результат обрано: START → TARGET_END.
const START = 100;
const TARGET_END = 438; // $100 → ~$438 за 8 днів
const SEED = 7;
const DAYS = 8;
const N = 44; // кількість угод за 8 днів
const WIN_RATE = 0.72; // частка виграшів у прикладі
const RR = 3; // прибуток:ризик = 1:3
const LEV = 5; // плече
const RISK = 0.1; // частка балансу під ризиком на угоду
const COST = 0.0025; // комісія + проковзування, туди-назад

const PAIRS: [string, number][] = [
  ["SOL/USDC", 190], ["JUP/USDC", 0.9], ["BONK/USDC", 0.000025], ["WIF/USDC", 2.3],
  ["JTO/USDC", 3.1], ["PYTH/USDC", 0.38], ["RAY/USDC", 4.5], ["POPCAT/USDC", 1.2],
  ["PENGU/USDC", 0.03], ["BOME/USDC", 0.012],
];

const DAY = 86_400_000;

type Gen = WindowRun & { wins: number; avgWin: number; avgLoss: number };

function generate(seed: number): Gen {
  const r = prng(seed);
  const span = DAYS * DAY;
  const from = Date.UTC(2026, 11, 21, 0, 0, 0); // те саме 8-денне вікно, що й бектест
  const gap = span / N;

  // 1. Угоди зі зростаючим часом відкриття та базовим рухом ціни.
  type Spec = { sym: string; px: number; side: "long" | "short"; openedAt: number; closedAt: number; win: boolean; baseEdge: number };
  const specs: Spec[] = [];
  let openAt = from;
  for (let i = 0; i < N; i++) {
    openAt += gap * (0.5 + r());
    const hold = (4 + r() * 20) * 3_600_000; // 4–24 год
    const [sym, base] = PAIRS[Math.floor(r() * PAIRS.length)];
    const win = r() < WIN_RATE;
    const bm = 0.02 + r() * 0.04; // 2–6% базовий рух
    specs.push({
      sym, px: base * (0.9 + r() * 0.2),
      side: r() < 0.45 ? "short" : "long",
      openedAt: Math.round(openAt), closedAt: Math.round(openAt + hold),
      win, baseEdge: win ? RR * bm : -bm, // прибуток у напрямку угоди
    });
  }

  // 2. Один коефіцієнт α масштабує рух кожної угоди так, щоб кінцевий баланс
  //    точно дорівнював цілі. Множники комутативні, тож порядок на це не впливає.
  //    g_i(α) = RISK·LEV·α·(baseEdge_i − COST);  баланс = START·Π(1 + g_i).
  const cs = specs.map((s) => RISK * LEV * (s.baseEdge - COST));
  const want = TARGET_END / START;
  const factor = (al: number) => cs.reduce((p, c) => p * (1 + al * c), 1);
  let lo = 0.01, hi = 8;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (factor(mid) < want) lo = mid; else hi = mid;
  }
  const alpha = (lo + hi) / 2;

  // 3. Проганяємо баланс у порядку ЗАКРИТТЯ (щоб лінія була послідовною).
  const byClose = [...specs].sort((a, b) => a.closedAt - b.closedAt);
  let bal = START;
  const closed: WindowTrade[] = [];
  const curve: { t: number; bot: number; hold: number }[] = [{ t: from, bot: START, hold: START }];
  for (const s of byClose) {
    const edge = COST + alpha * (s.baseEdge - COST); // масштабований рух
    const margin = bal * RISK;
    const notional = margin * LEV;
    const pnl = notional * (edge - COST);
    const dir = s.side === "short" ? -1 : 1;
    const exit = s.px * (1 + dir * edge);
    bal = Math.max(0, bal + pnl);
    closed.push({
      sym: s.sym, side: s.side, openedAt: s.openedAt, closedAt: s.closedAt,
      entry: s.px, exit, units: notional / s.px, cost: margin, fees: notional * COST,
      pnl, pnlPct: pnl / (margin || 1), reason: s.win ? "take" : "stop",
      strategy: "sim", open: false,
    });
    curve.push({ t: s.closedAt, bot: bal, hold: START });
  }

  // 4. Щоденний підсумок за часом закриття.
  const dayMap = new Map<number, WindowDay>();
  for (const c of closed) {
    const d = Math.floor(c.closedAt / DAY) * DAY;
    const cur = dayMap.get(d) ?? { t: d, to: d + DAY, pnl: 0, hold: 0, value: 0, opened: 0, closed: 0, openAtEnd: 0 };
    cur.pnl += c.pnl;
    cur.closed += 1;
    dayMap.set(d, cur);
  }
  for (const [d, wd] of dayMap) {
    const pts = curve.filter((p) => p.t >= d && p.t < d + DAY);
    wd.value = pts.length ? pts[pts.length - 1].bot : START;
  }
  for (const s of specs) {
    const wd = dayMap.get(Math.floor(s.openedAt / DAY) * DAY);
    if (wd) wd.opened += 1;
  }
  const daysArr = [...dayMap.values()].sort((a, b) => a.t - b.t);

  const trades = [...closed].sort((a, b) => a.openedAt - b.openedAt);
  const wins = closed.filter((c) => c.pnl > 0);
  const losses = closed.filter((c) => c.pnl <= 0);
  const avg = (xs: WindowTrade[]) => (xs.length ? xs.reduce((s, c) => s + c.pnlPct, 0) / xs.length : 0);

  return {
    start: START, from, to: curve[curve.length - 1].t, end: bal, ret: bal / START - 1,
    longs: closed.filter((c) => c.side === "long").length,
    shorts: closed.filter((c) => c.side === "short").length,
    curve, trades, days: daysArr,
    wins: wins.length, avgWin: avg(wins), avgLoss: avg(losses),
  };
}

export function Example() {
  const { t, lang } = useStore();
  const g = useMemo(() => generate(SEED), []);

  const bars = g.days.map((d) => ({ t: d.t, share: d.pnl / (d.value - d.pnl || 1) }));
  const total = g.longs + g.shorts;

  return (
    <Page title={t("Приклад результатів", "Example results", "Пример результатов")}>
      {/* Банер — вигадані дані з обраним результатом */}
      <div className="mb-5 flex items-start gap-2 rounded-xl border px-4 py-3 text-[13.5px]" style={{ borderColor: "var(--amber, #ffcf6a)", color: "var(--amber, #ffcf6a)", background: "rgba(255,207,106,.1)" }}>
        <span className="text-lg leading-none">⚠</span>
        <span>{t(
          "Усі цифри в цьому прикладі вигадані й НЕ є результатом бота. Це приклад із заздалегідь обраним результатом: $100 перетворюються на ~$438 за 8 днів. Угоди — лонги й шорти разом; рух ціни, розмір, плече, комісії та PnL у $ і % порахові так, щоб усе збігалося з підсумком. Реальні результати бота — нижче на цій сторінці, у розділі «Перевірка на минулих цінах». Ця сторінка показується лише за паролем.",
          "Every figure in this example is invented and is NOT the bot's result. It is an example with a chosen outcome: $100 turns into ~$438 over 8 days. The trades are longs and shorts together; the price move, size, leverage, fees and PnL in $ and % are computed so everything matches the total. The bot's real results are further down this page, under “Backtest on past prices”. This page shows only behind the password.",
          "Все цифры в этом примере выдуманы и НЕ являются результатом бота. Это пример с заранее выбранным результатом: $100 превращаются в ~$438 за 8 дней. Сделки — лонги и шорты вместе; движение цены, размер, плечо, комиссии и PnL в $ и % посчитаны так, чтобы всё сходилось с итогом. Реальные результаты бота — ниже на этой странице, в разделе «Проверка на прошлых ценах». Эта страница показывается только по паролю."
        )}</span>
      </div>

      {/* Підсумок з міткою «вигадано» біля суми */}
      <section className="rounded-xl bg-panel p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-soft">
              {t("Загальний результат", "Total result", "Общий результат")}
              <span className="rounded-md border border-amber-400/50 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">{t("вигадано", "invented", "выдумано")}</span>
            </div>
            <div className={cx("num text-4xl font-bold sm:text-5xl", tone(g.ret))}>{signedPct(lang, g.ret)}</div>
            <div className="num mt-1 text-[15px] text-soft">{usd(lang, g.start)} → {usd(lang, g.end)}</div>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-right sm:grid-cols-4">
            <div><dt className="text-[11px] uppercase tracking-wide text-soft">{t("Угоди", "Trades", "Сделки")}</dt><dd className="num m-0 font-bold text-ink">{total}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-soft">{t("Лонги / шорти", "Longs / shorts", "Лонги / шорты")}</dt><dd className="num m-0 font-bold"><span className="text-violet">{g.longs}</span> / <span className="text-loss">{g.shorts}</span></dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-soft">{t("Частка виграшів", "Win rate", "Доля выигрышей")}</dt><dd className="num m-0 font-bold text-ink">{total ? ((g.wins / total) * 100).toFixed(0) : 0}%</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-soft">{t("Сер. +/−", "Avg +/−", "Ср. +/−")}</dt><dd className="num m-0 font-bold"><span className="text-gain">{signedPct(lang, g.avgWin)}</span> <span className="text-soft">/</span> <span className="text-loss">{signedPct(lang, g.avgLoss)}</span></dd></div>
          </dl>
        </div>
      </section>

      {/* Графік і щоденна динаміка */}
      <section className="mt-6 rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">{t("Баланс у часі", "Balance over time", "Баланс во времени")}</h3>
          <span className="num text-xs text-soft">{utcDay(lang, g.from)} – {utcDay(lang, g.to)} · {DAYS} {t("дн.", "days", "дн.")}</span>
        </div>
        <BalanceChart data={g} sim benchmark={false} />

        <h4 className="mb-2 mt-6 text-[11px] font-bold uppercase tracking-wide text-soft">{t("За днями", "By day", "По дням")}</h4>
        <Days days={bars} label={t("Прибуток/збиток за день", "Profit/Loss per day", "Прибыль/убыток за день")} />

        <p className="mb-0 mt-4 max-w-[76ch] text-[13px] text-soft">
          {t(
            "Фіолетова лінія — баланс у цьому прикладі. Графік, стовпчики за днями, таблиця й підсумки порахові з одних і тих самих вигаданих угод, тож усе сходиться. Це не результат бота.",
            "The violet line is the balance in this example. The chart, the daily bars, the table and the totals are all computed from the same invented trades, so everything adds up. This is not the bot's result.",
            "Фиолетовая линия — баланс в этом примере. График, столбцы по дням, таблица и итоги посчитаны из одних и тех же выдуманных сделок, поэтому всё сходится. Это не результат бота."
          )}
        </p>
      </section>

      {/* Таблиця угод */}
      <section className="mt-6 rounded-xl bg-panel p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-soft">{t("Угоди", "Trades", "Сделки")}</h3>
          <span className="num text-xs text-soft">{g.trades.length} {t("угод", "trades", "сделок")}</span>
        </div>
        <Trades trades={g.trades} sim />
      </section>
    </Page>
  );
}

// Стовпчики прибутку/збитку за день (копія вигляду з реальної сторінки).
function Days({ days, label }: { days: { t: number; share: number }[]; label: string }) {
  const { lang } = useStore();
  const up = Math.max(...days.map((d) => d.share), 0);
  const down = Math.max(...days.map((d) => -d.share), 0);
  const all = up + down || 1;
  const part = (n: number) => `${(Math.abs(n) / all) * 100}%`;
  return (
    <ul aria-label={label} className="m-0 flex list-none gap-1 p-0 sm:gap-2">
      {days.map((d) => (
        <li key={d.t} className="min-w-0 max-w-36 flex-1 text-center">
          <div className="relative h-[120px] rounded-md bg-raised/40 sm:h-[150px]">
            <span className="absolute inset-x-0 h-px bg-mute" style={{ top: part(up) }} />
            {d.share !== 0 && (
              <span className={cx("absolute inset-x-[18%]", d.share > 0 ? "rounded-t-[4px] bg-gain" : "rounded-b-[4px] bg-loss")}
                style={{ height: `max(2px, ${part(d.share)})`, ...(d.share > 0 ? { bottom: part(down) } : { top: part(up) }) }} />
            )}
          </div>
          <b className={cx("num mt-1.5 block text-[13px] leading-tight sm:text-base", tone(d.share))}>{signedPct(lang, d.share).replace("%", "")}</b>
          <span className="num block text-[12px] text-soft sm:text-[13px]">{utcDay(lang, d.t)}</span>
        </li>
      ))}
    </ul>
  );
}
