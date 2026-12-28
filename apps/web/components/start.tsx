"use client";

import { motion } from "framer-motion";
import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BrowserBackend, START_RANGE } from "@/lib/client/market";
import { parseAmount, usd } from "@/lib/format";
import { styled, type Style } from "@/lib/terminal/engine";
import { STYLE, STYLES } from "@/lib/terminal/text";
import { useStore } from "./providers";
import { Button, cx, Modal } from "./ui";

const STEPS = [100, 150, 200, 300, 500, 750, 1_000, 1_500, 2_000, 3_000, 5_000, 7_500, 10_000];
const STARS = [
  { from: 100, uk: "Іскра", en: "Spark", ru: "Искра", color: "#ffb48c" },
  { from: 1_000, uk: "Комета", en: "Comet", ru: "Комета", color: "#e79ab8" },
  { from: 5_000, uk: "Планета", en: "Planet", ru: "Планета", color: "#c090e6" },
  { from: 10_000, uk: "Зоря", en: "Star", ru: "Звезда", color: "#a084ff" },
];
const starOf = (n: number) => STARS.findLast((s) => n >= s.from) ?? STARS[0];

/** The starting sum as a star: the more money, the larger it is. Every dot on the orbit is a trade the bot may hold. */
function Orbit({ amount, slots, color }: { amount: number; slots: number; color: string }) {
  const [low, high] = START_RANGE;
  const r = 13 + 27 * (Math.log(Math.min(high, Math.max(low, amount)) / low) / Math.log(high / low));
  return (
    <svg viewBox="-80 -80 160 160" className="size-[136px] shrink-0 sm:size-[156px]" aria-hidden>
      <defs><radialGradient id="star" cx="38%" cy="34%"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".35" stopColor={color} /><stop offset="1" stopColor={color} stopOpacity=".55" /></radialGradient></defs>
      <circle r="66" fill="none" stroke="#352a42" />
      <motion.circle initial={false} animate={{ r: r + 11 }} fill={color} opacity=".16" transition={{ type: "spring", stiffness: 160, damping: 16 }} />
      <motion.circle initial={false} animate={{ r }} fill="url(#star)" transition={{ type: "spring", stiffness: 160, damping: 14 }} />
      <motion.g animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: "linear" }}>
        <circle r="66" fill="none" />
        {Array.from({ length: slots }, (_, i) => { const a = (i / slots) * 2 * Math.PI; return <circle key={i} cx={Number((66 * Math.cos(a)).toFixed(2))} cy={Number((66 * Math.sin(a)).toFixed(2))} r="3.4" fill="#1b1524" stroke={color} strokeWidth="1.6" />; })}
      </motion.g>
    </svg>
  );
}

function StartBody({ backend }: { backend: BrowserBackend }) {
  const { t, lang, view, say, setPanel } = useStore();
  const [text, setText] = useState("1000");
  /** Pressed before the first prices came: the bot starts as soon as they do. */
  const [waiting, setWaiting] = useState(false);
  const amount = parseAmount(text);
  const ok = amount !== null && amount >= START_RANGE[0] && amount <= START_RANGE[1];
  const shown = amount ?? 0;
  const star = starOf(shown);
  
  const [style, setStyle] = useState<Style>("rebound");
  const { riskPct, maxOpenRiskPct, maxPositions } = styled(view!.state.limits, style);
  const nearest = STEPS.reduce((best, s, i) => (Math.abs(s - shown) < Math.abs(STEPS[best] - shown) ? i : best), 0);
  const money = (n: number) => usd(lang, n, n < 10 && !Number.isInteger(n) ? 2 : 0);
  const change = (v: string) => (setText(v), setWaiting(false));
  const start = () => {
    if (!ok) return;
    if (!backend.priced()) return setWaiting(true);
    try {
      backend.begin(amount, style);
      setPanel(null);
      say("plain", t(`Бот стартував із ${money(amount)}. Він шукає перший сигнал.`, `The bot started with ${money(amount)}. It is looking for the first signal.`, `Бот стартовал с ${money(amount)}. Он ищет первый сигнал.`));
    } catch {
      setWaiting(true);
    }
  };
  const go = useRef(start);
  go.current = start;
  /* Every view brings the latest prices, so this is the moment to try again. */
  useEffect(() => {
    if (waiting) go.current();
  }, [waiting, view]);
  return (
    <form onSubmit={(e) => (e.preventDefault(), start())}>
      <div className="flex items-center gap-4 sm:gap-6">
        <Orbit amount={shown} slots={maxPositions} color={star.color} />
        <div className="min-w-0">
          <div className="font-semibold" style={{ color: star.color }} aria-live="polite">{t(star.uk, star.en, star.uk)}</div>
          <label className="display flex items-baseline text-[clamp(28px,8vw,38px)] leading-tight">
            <span aria-hidden className="text-mute">$</span>
            <input value={text} onChange={(e) => change(e.target.value)} inputMode="decimal" aria-label={t("Стартова сума", "Starting sum", "Стартовая сумма")} aria-invalid={!ok} aria-describedby="start-hint" className="num w-full min-w-0 bg-transparent outline-none" />
          </label>
          <p id="start-hint" className={cx("m-0 text-[15px]", ok ? "text-mute" : "text-loss")}>{t(`Від ${money(START_RANGE[0])} до ${money(START_RANGE[1])}, гроші віртуальні`, `From ${money(START_RANGE[0])} to ${money(START_RANGE[1])}, the money is virtual`, `От ${money(START_RANGE[0])} до ${money(START_RANGE[1])}, деньги виртуальные`)}</p>
        </div>
      </div>
      <input type="range" min={0} max={STEPS.length - 1} step={1} value={nearest} onChange={(e) => change(String(STEPS[Number(e.target.value)]))} aria-label={t("Вибрати суму", "Pick a sum", "Выбрать сумму")} aria-valuetext={money(STEPS[nearest])} className="mt-4 h-8 w-full cursor-pointer" style={{ accentColor: star.color }} />
      <div className="grid grid-cols-4 gap-2">
        {STARS.map((s) => <button key={s.from} type="button" aria-pressed={shown === s.from} onClick={() => change(String(s.from))} className={cx("num min-h-11 rounded-md border text-[15px] font-semibold", shown === s.from ? "border-violet bg-violet-deep text-ink" : "border-line text-soft hover:text-ink")}>{money(s.from)}</button>)}
      </div>
      <div role="group" aria-label={t("Стиль торгівлі", "Trading style", "Стиль торговли")} className="mt-4 grid grid-cols-3 gap-2">
        {STYLES.map((k) => <button key={k} type="button" aria-pressed={style === k} onClick={() => setStyle(k)} className={cx("min-h-11 rounded-md border px-2 py-1.5 text-[15px] font-semibold", style === k ? "border-violet bg-violet-deep text-ink" : "border-line text-soft hover:text-ink")}>{t(...STYLE[k].name)}</button>)}
      </div>
      <p className="mb-0 mt-2 min-h-[2.8em] text-[15px] text-mute">{t(...STYLE[style].hint)}{style === "rebound" && ` ${t("За 5 місяців перевірки +8,5%, але це може бути випадковістю.", "5-month test: +8.5%.", "За 5 месяцев проверки: +8,5%.")}`}</p>
      <p className="mb-4 mt-3 text-soft">{ok ? t(`До ${maxPositions} угод одночасно. За стопами одна угода ризикує приблизно ${money((amount * riskPct) / 100)}, усі разом до ${money((amount * maxOpenRiskPct) / 100)}.`, `Up to ${maxPositions} trades at once. At its stop one trade risks about ${money((amount * riskPct) / 100)}, all together up to ${money((amount * maxOpenRiskPct) / 100)}.`, `До ${maxPositions} сделок одновременно. Риск по стопу около ${money((amount * riskPct) / 100)} на сделку, на все вместе до ${money((amount * maxOpenRiskPct) / 100)}.`) : t("Введіть суму в цих межах.", "Enter a sum within these limits.", "Введите сумму в этих пределах.")}</p>
      <Button type="submit" className="w-full" disabled={!ok || waiting}><Play size={18} aria-hidden />{waiting ? t("Отримую свіжі ціни…", "Getting current prices…", "Получаю свежие цены…") : ok ? t(`Запустити бота з ${money(amount)}`, `Start the bot with ${money(amount)}`, `Запустить бота с ${money(amount)}`) : t("Запустити бота", "Start the bot", "Запустить бота")}</Button>
      <p className="mb-0 text-center text-[15px] text-mute">{t("Відлік почнеться з цієї хвилини, на живих цінах. Можливий і плюс, і мінус.", "It counts from this minute, on live prices. Past results do not guarantee profit.", "Отсчёт начнётся с этой минуты, на живых ценах. Прошлый результат не гарантирует прибыли.")}</p>
    </form>
  );
}

/** Greets a visitor without an account. Closing it leaves everything open to look at, with the bot off. */
export function StartWindow() {
  const { t, view, backend, panel, setPanel } = useStore();
  const offered = useRef<unknown>(null);
  const empty = backend instanceof BrowserBackend && !!view && !view.state.vault;
  useEffect(() => {
    if (!empty) return void (offered.current = null);
    if (offered.current === backend) return;
    offered.current = backend;
    setPanel("start");
  }, [empty, backend, setPanel]);
  return <Modal open={panel === "start" && empty} onClose={() => setPanel(null)} title={t("З якої суми почнемо?", "How much do we start with?", "С какой суммы начнём?")}>{empty && <StartBody backend={backend} />}</Modal>;
}
