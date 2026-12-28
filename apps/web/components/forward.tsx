"use client";

import { useEffect, useState } from "react";
import { day, signedPct } from "@/lib/format";
import type { LIVE } from "@/lib/forward/sim";
import { useStore } from "./providers";
import { cx, tone } from "./ui";

type Row = { id: (typeof LIVE)[number]; total: number; drawdown: number; closed: number; wins: number; open: number };
type Forward = { start: number; to: number; hold: number; ideas: Row[] };

/** Fixed rules on prices that did not exist when they were written down. Computed on the server when somebody looks. */
export function ForwardTest() {
  const { t, lang, framed } = useStore();
  const [x, setX] = useState<Forward | "failed" | null>(null);
  useEffect(() => {
    if (framed) return;
    let on = true;
    fetch("/api/forward").then((r) => (r.ok ? r.json() : Promise.reject())).then((v: Partial<Forward>) => on && setX(v.ideas ? (v as Forward) : "failed")).catch(() => on && setX("failed"));
    return () => void (on = false);
  }, [framed]);
  if (framed) return null;
  const names: Record<Row["id"], [string, string]> = {
    current: [t("Теперішній стиль", "Current style", "Текущий стиль"), t("Купує після різкого падіння за 4 години, продає за добу.", "Buys after a sharp 4-hour fall, sells a day later.", "Покупает после резкого падения за 4 часа, продаёт через сутки.")],
    deep: [t("Глибоке падіння", "Deep fall", "Глубокое падение"), t("Купує після різкого падіння за добу, продає біля середньої ціни.", "Buys after a sharp one-day fall, sells near the average price.", "Покупает после резкого падения за сутки, продаёт у средней цены.")],
    month: [t("Місячний тренд SOL", "Monthly SOL trend", "Месячный тренд SOL"), t("Іде за напрямком SOL за 28 днів, угода на 5 днів.", "Follows SOL's 28-day direction, five days per trade.", "Идёт по направлению SOL за 28 дней, сделка на 5 дней.")],
  };
  const fresh = x && x !== "failed" && x.to > x.start;
  return (
    <section className="mt-5 rounded-xl bg-panel p-4 sm:p-6">
      <h2 className="m-0 text-lg">{t("Ідеї на нових цінах", "Ideas on new prices", "Идеи на новых ценах")}</h2>
      <p className="mb-0 mt-1 max-w-[80ch] text-soft">{t("Правила записано 28 грудня, відлік іде з 29 грудня. Гроші віртуальні, витрати враховано, відкрита сторінка для цього не потрібна.", "The rules were written down on December 28 and counting starts on December 29. Virtual money, costs included, and no page has to stay open.", "Правила записаны 28 декабря, отсчёт идёт с 29 декабря. Деньги виртуальные, расходы учтены, открытая страница для этого не нужна.")}</p>
      {x === "failed" ? <p className="mb-0 mt-4 text-mute">{t("Архів цін зараз не відповідає. Спробуйте пізніше.", "The price archive is not answering right now. Try again later.", "Архив цен сейчас не отвечает. Попробуйте позже.")}</p>
        : !x ? <p className="mb-0 mt-4 text-mute" role="status">{t("Рахую на останніх цінах…", "Computing on the latest prices…", "Считаю на последних ценах…")}</p>
        : (
          <>
            <ul className="m-0 mt-4 list-none divide-y divide-line p-0">
              {x.ideas.map((r) => (
                <li key={r.id} className="grid gap-x-6 gap-y-2 py-3.5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                  <div><h3 className="m-0 text-base">{names[r.id][0]}</h3><p className="m-0 text-[15px] text-soft">{names[r.id][1]}</p></div>
                  <dl className="num m-0 grid grid-cols-3 gap-x-6 md:w-[420px]">{([
                    [t("Угод", "Trades", "Сделок"), t(`${r.closed} зі 100`, `${r.closed} of 100`, `${r.closed} из 100`), ""],
                    [t("У плюс", "Won", "В плюс"), r.closed ? `${Math.round((100 * r.wins) / r.closed)}%` : "–", ""],
                    [t("Разом", "Total", "Итого"), signedPct(lang, r.total), tone(r.total)],
                  ] as const).map(([k, v, c]) => <div key={k}><dt className="text-[15px] text-mute">{k}</dt><dd className={cx("m-0 text-lg font-semibold", c)}>{v}</dd></div>)}</dl>
                </li>
              ))}
            </ul>
            <p className="num mb-0 mt-3 max-w-[95ch] text-[15px] text-mute">
              {fresh ? t(`Ціни до ${day(lang, x.to - 1)}, SOL за цей час ${signedPct(lang, x.hold)}.`, `Prices up to ${day(lang, x.to - 1)}; SOL over the same time ${signedPct(lang, x.hold)}.`, `Цены до ${day(lang, x.to - 1)}, SOL за это время ${signedPct(lang, x.hold)}.`) : t("Перші цифри з'являться 30 грудня: денні ціни приходять із запізненням на добу.", "The first figures appear on December 30: daily prices arrive a day late.", "Первые цифры появятся 30 декабря: дневные цены приходят с опозданием на сутки.")}{" "}
              {t("Ідея проходить, якщо після 100 угод понад 63% із них у плюсі, загалом є прибуток і він більший, ніж у теперішнього стилю.", "An idea passes if after 100 trades more than 63% of them won, it is in profit overall and ahead of the current style.", "Идея проходит, если после 100 сделок больше 63% из них в плюсе, в итоге есть прибыль и она больше, чем у текущего стиля.")}
            </p>
          </>
        )}
    </section>
  );
}
