"use client";

import { useState } from "react";
import { num, parseAmount } from "@/lib/format";
import { BrowserBackend } from "@/lib/client/market";
import { ReplayBackend } from "@/lib/client/replay";
import { LIMIT_RANGE, PRESET, styled, type Limits, type NumericLimit, type Style } from "@/lib/terminal/engine";
import { STYLE, STYLES } from "@/lib/terminal/text";
import { useStore } from "./providers";
import { Button, cx, Page, Switch, Tabs } from "./ui";

export function Settings() {
  const { t, lang, setLang, view, act, say, source, setSource, onlyReplay, backend } = useStore();
  const { limits } = view!.state;
  const fields: [NumericLimit, string, string][] = [
    ["riskPct", t("Можна втратити на одній угоді", "One trade may lose"), "%"], ["maxOpenRiskPct", t("Можна втратити на всіх відкритих разом", "All open trades may lose"), "%"], ["maxTradeUsd", t("Найбільша угода", "Largest trade"), "$"], ["maxPositions", t("Позицій одночасно", "Positions at once"), ""], ["maxPerKind", t("Позицій одного виду, наприклад мемів", "Positions of one kind, such as memes"), ""], ["maxTradesPerDay", t("Угод на день", "Trades per day"), ""], ["maxDailyLossUsd", t("Денний збиток, після якого стоп", "Daily loss that halts trading"), "$"], ["maxSlippagePct", t("Найбільший вплив на ціну", "Largest price impact"), "%"],
    ["minLiquidityUsd", t("Найменша ліквідність пари", "Smallest pair liquidity"), "$"], ["maxHoldHours", t("Тримати позицію не довше", "Hold a position at most"), t("год", "h")], ["lossStreak", t("Збитків поспіль до паузи", "Losses in a row before a pause"), ""],
  ];
  const [text, setText] = useState(() => Object.fromEntries(fields.map(([k]) => [k, String(limits[k]).replace(".", lang === "uk" ? "," : ".")])) as Record<NumericLimit, string>);
  const [sideways, setSideways] = useState(limits.sideways);
  const [style, setStyle] = useState(limits.style);
  const [erase, setErase] = useState(false);
  const shown = (l: Limits) => Object.fromEntries(fields.map(([k]) => [k, String(l[k]).replace(".", lang === "uk" ? "," : ".")])) as Record<NumericLimit, string>;
  /* Limits the person has changed stay as they are. */
  const choose = (to: Style) => {
    const now = { ...limits, ...Object.fromEntries(fields.map(([k]) => [k, read(k) ?? limits[k]])), style };
    setStyle(to);
    setText(shown(styled(now, to)));
  };
  const read = (k: NumericLimit) => { const n = parseAmount(text[k]); return n !== null && n >= LIMIT_RANGE[k][0] && n <= LIMIT_RANGE[k][1] && (!["maxPositions", "lossStreak", "maxPerKind", "maxTradesPerDay"].includes(k) || Number.isInteger(n)) ? n : null; };
  const ok = fields.every(([k]) => read(k) !== null);
  const save = async () => { if (ok && (await act({ type: "limits", limits: { ...Object.fromEntries(fields.map(([k]) => [k, read(k)])), sideways, style } as Limits }))) say("plain", t("Ліміти збережено.", "Limits saved.")); };
  const h2 = "m-0 mb-3 text-lg";
  return (
    <Page title={t("Налаштування", "Settings")}>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <form onSubmit={(e) => (e.preventDefault(), void save())}>
          <h2 className={h2}>{t("Стиль торгівлі", "Trading style")}</h2>
          <div role="group" aria-label={t("Стиль торгівлі", "Trading style")} className="mb-8 grid gap-2">
            {STYLES.map((k) => <button key={k} type="button" aria-pressed={style === k} onClick={() => choose(k)} className={cx("rounded-md border px-3 py-2 text-left", style === k ? "border-violet bg-violet-deep text-ink" : "border-line text-soft hover:text-ink")}><b className="block">{t(...STYLE[k].name)}</b><span className="text-[15px]">{t(...STYLE[k].hint)}</span></button>)}
          </div>
          <h2 className={h2}>{t("Ліміти ризику", "Risk limits")}</h2>
          <p className="mt-0 text-soft">{t("Їх перевіряє код перед кожною купівлею. Продаж і вивід вони не блокують.", "Code checks them before every purchase. They never block a sale or a withdrawal.")}</p>
          <div className="divide-y divide-line border-y border-line">
            {fields.map(([k, name, unit]) => {
              const bad = read(k) === null;
              return (
                <div key={k} className="grid grid-cols-[minmax(0,1fr)_150px] items-center gap-4 py-2">
                  <label htmlFor={k}>{name}{bad && <span id={`${k}-hint`} className="num block text-[15px] text-loss">{t("Від", "From")} {num(lang, LIMIT_RANGE[k][0])} {t("до", "to")} {num(lang, LIMIT_RANGE[k][1])}</span>}</label>
                  <span className={cx("flex items-center gap-2 rounded-md border bg-raised px-3", bad ? "border-loss" : "border-line focus-within:border-violet")}><input id={k} inputMode="decimal" value={text[k]} aria-invalid={bad} aria-describedby={bad ? `${k}-hint` : undefined} onChange={(e) => setText({ ...text, [k]: e.target.value })} className="num h-11 min-w-0 flex-1 bg-transparent text-right text-base font-semibold outline-none" />{unit && <span className="text-mute">{unit}</span>}</span>
                </div>
              );
            })}
            <Switch checked={sideways} onChange={setSideways} label={t("Угоди в русі вбік", "Sideways trades")} hint={t("Купувати біля нижнього краю, коли ринок стоїть. Самі угоди були збиткові, але загальний результат від них то кращав, то гіршав.", "Buy near the lower edge while the market goes nowhere. The trades themselves lost money, yet the overall result was sometimes better and sometimes worse with them.")} />
          </div>
          <div className="mt-4 flex gap-3"><Button type="submit" disabled={!ok}>{t("Зберегти", "Save")}</Button><Button look="quiet" onClick={() => (setSideways(false), setText(shown(PRESET[style])))}>{t("Типові значення", "Defaults")}</Button></div>
        </form>
        <div className="grid content-start gap-10">
          <section><h2 className={h2}>{t("Мова", "Language")}</h2><Tabs label={t("Мова", "Language")} value={lang} onChange={setLang} items={[["uk", "Українська"], ["en", "English"]]} /></section>
          <section><h2 className={h2}>{t("Дані", "Data")}</h2>
            {onlyReplay ? <p className="m-0 text-soft">{t("Тут програється запис реального ринку. Режим наживо працює в застосунку, який ви запускаєте в себе.", "This page plays a recording of the real market. Live mode works in the app you run yourself.")}</p> : <><Tabs label={t("Джерело даних", "Data source")} value={source} onChange={setSource} items={[["live", t("Наживо", "Live")], ["replay", t("Запис ринку", "Recording")]]} /><p className="text-soft">{backend instanceof BrowserBackend ? t("Наживо бот торгує від моменту запуску, поки сторінку відкрито. Запис показує минулий тиждень, його можна прискорити. Рахунки окремі.", "Live, the bot trades from the moment you start it, while the page is open. The recording shows a past week and can run faster. Each has its own account.") : t("У запису можна прискорити час. Рахунки в цих режимах окремі.", "The recording can run faster than real time. Each mode has its own account.")}</p></>}
          </section>
          <section><h2 className={h2}>{t("Реальна торгівля", "Real trading")}</h2><p className="m-0 text-soft">{t("Вимкнена. У застосунку немає коду, який міг би підписати чи надіслати справжню транзакцію.", "Off. The app has no code that could sign or send a real transaction.")}</p></section>
          <section><h2 className={h2}>{t("Почати спочатку", "Start over")}</h2><p className="mt-0 text-soft">{t("Стирає віртуальний рахунок, угоди й журнал. Ліміти лишаються.", "Erases the virtual account, trades and log. The limits stay.")}</p><div className="flex flex-wrap gap-3"><Button look="danger" onBlur={() => setErase(false)} onClick={() => (erase ? (setErase(false), void act({ type: "reset" }).then((x) => x && say("plain", t("Рахунок порожній.", "The account is empty.")))) : setErase(true))}>{erase ? t("Стерти все?", "Erase everything?") : backend instanceof BrowserBackend ? t("Почати з нової суми", "Start with a new sum") : t("Порожній рахунок", "Empty account")}</Button>{backend instanceof ReplayBackend && <Button look="quiet" onClick={() => (backend.restart(), say("plain", t("Новий рахунок без угод.", "A new account with no trades.")))}>{t("Запис спочатку", "Restart the recording")}</Button>}{backend instanceof ReplayBackend && <Button look="quiet" onClick={() => (backend.restart(true), say("plain", t("Показано торгівлю за весь тиждень запису.", "Now showing trades for the whole recorded week.")))}>{t("Показати весь тиждень", "Show the whole week")}</Button>}</div></section>
        </div>
      </div>
    </Page>
  );
}
