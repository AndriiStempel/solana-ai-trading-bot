"use client";

import { useEffect, useState } from "react";
import { recording } from "@/lib/client/replay";
import { dateTime, signedPct, usd } from "@/lib/format";
import { DEFAULT_LIMITS } from "@/lib/terminal/engine";
import { backtest, type Backtest } from "@/lib/terminal/world";
import { TimeChart } from "./equity";
import { useStore } from "./providers";
import { Page, Rows, Skeleton, tone } from "./ui";

export function Results() {
  const { t, lang, snapshotUrl } = useStore();
  const [b, setB] = useState<Backtest | null | "failed">(null);
  useEffect(() => {
    let on = true;
    recording(snapshotUrl).then((rec) => setTimeout(() => on && setB(backtest(rec, DEFAULT_LIMITS)), 30), () => on && setB("failed"));
    return () => void (on = false);
  }, [snapshotUrl]);
  if (b === "failed") return <Page title={t("Перевірка на історії", "Backtest")}><p>{t("Запис ринку не завантажився. Оновіть сторінку.", "The market recording did not load. Refresh the page.")}</p></Page>;
  if (!b) return <Page title={t("Перевірка на історії", "Backtest")}><Skeleton className="h-80" /></Page>;
  const better = b.ret > b.hold;
  const days = Math.round((b.to - b.from) / 86_400_000);
  const step = Math.max(1, Math.floor(b.curve.length / 400));
  const curve = b.curve.filter((_, i) => i % step === 0 || i === b.curve.length - 1);
  return (
    <Page title={better ? t("Бот випередив утримання SOL", "The bot beat holding SOL") : t("Бот відстав від утримання SOL", "The bot trailed holding SOL")}>
      <p className="mt-0 max-w-[70ch] text-lg text-soft">{t(`Ті самі правила, що торгують у терміналі, прогнано на реальних свічках за ${days} дн. Стартова сума ${usd(lang, b.start, 0)}, Claude у перевірці участі не брав.`, `The same rules that trade in the terminal, run over ${days} days of real candles. Starting with ${usd(lang, b.start, 0)}; Claude took no part in this test.`)}</p>
      <div className="my-6 flex flex-wrap gap-x-14 gap-y-4">
        {([[t("Бот за правилами", "Rule-based bot"), b.ret], [t("Просто тримати SOL", "Simply holding SOL"), b.hold]] as const).map(([k, v]) => <div key={k}><div className="text-soft">{k}</div><div className={`num display text-[clamp(34px,5vw,54px)] leading-tight ${tone(v)}`}>{signedPct(lang, v)}</div></div>)}
      </div>
      <TimeChart title={t("Перевірка на історії", "Backtest")} height={320} times={curve.map((p) => p.t)} lines={[{ name: t("Бот", "Bot"), color: "#d97f4e", values: curve.map((p) => p.bot) }, { name: t("Тримати SOL", "Hold SOL"), color: "#4a90e0", dash: true, values: curve.map((p) => p.hold) }]} />
      <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-2">
        <section><h2 className="m-0 mb-2 text-lg">{t("Цифри", "Figures")}</h2><Rows rows={[{ label: t("Період", "Period"), value: `${dateTime(lang, b.from)} – ${dateTime(lang, b.to)}` }, { label: t("Угод", "Trades"), value: b.trades }, { label: t("З прибутком", "Winning"), value: `${b.wins} ${t("з", "of")} ${b.trades}` }, { label: t("Найбільша просадка", "Largest drawdown"), value: signedPct(lang, -b.drawdown) }, { label: t("Витрати на вхід", "Cost of entering"), value: usd(lang, b.costs) }]} /></section>
        <section><h2 className="m-0 mb-2 text-lg">{t("Чому цьому не варто вірити на слово", "Why not to take this at face value")}</h2>
          <ul className="m-0 grid list-disc gap-2 pl-5 text-soft">
            <li>{t(`${days} днів це замало. Інший тиждень може дати протилежний результат.`, `${days} days is too short. Another week could show the opposite.`)}</li>
            <li>{t("Пари відібрано за сьогоднішнім об'ємом. Токени, що тим часом згасли, у список не потрапили, і це прикрашає результат.", "Pairs were chosen by today's volume. Tokens that faded in the meantime are missing, which flatters the result.")}</li>
            <li>{t("Глибину ринку знято один раз, у минулому вона була іншою. Рух усередині 15-хвилинної свічки відтворено приблизно.", "Market depth was captured once and was different in the past. Movement inside a 15-minute candle is approximated.")}</li>
            <li>{t("Рішення приймаються лише за закритими свічками, майбутніх цін бот не бачить. Комісії та вплив на ціну враховано.", "Decisions use closed candles only, so the bot never sees future prices. Fees and price impact are included.")}</li>
          </ul>
        </section>
      </div>
    </Page>
  );
}
