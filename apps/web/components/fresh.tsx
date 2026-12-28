"use client";

import { useEffect, useState } from "react";
import { compact, num, plural, short, signedPct } from "@/lib/format";
import { outcome, QUIET, refresh, SETTLED_MS, watched, type Coin, type Sign } from "@/lib/market/fresh";
import { BrowserBackend } from "@/lib/client/market";
import { LabPanel } from "./lab";
import { useStore } from "./providers";
import { cx, Empty, Page, tone } from "./ui";

export function Fresh() {
  const { t, lang, framed, backend } = useStore();
  const [coins, setCoins] = useState<Coin[]>(watched);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (framed) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      if (!document.hidden) await refresh().then((c) => on && (setCoins(c), setFailed(false)), () => on && setFailed(true));
      if (on) timer = setTimeout(run, watched().length ? 30_000 : 10_000);
    };
    void run();
    const clock = setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      on = false;
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, [framed]);
  const title = t("Нові монети", "New coins");
  if (framed) return <Page title={title}><p className="m-0 text-lg text-soft">{t("Ця сторінка читає живі дані, тому працює лише на самому сайті.", "This page reads live data, so it works only on the site itself.")}</p></Page>;
  const sign: Record<Sign, string> = {
    flagged: t("позначено як підозрілу", "flagged as suspicious"), mint: t("можна додрукувати", "more can be minted"), freeze: t("можуть заморозити", "can be frozen"), holders: t("понад 60% у кількох власників", "over 60% with a few holders"),
    serial: t("творець штампує монети", "serial creator"), creator: t("творець тримає понад 5%", "creator holds over 5%"), thin: t("мало ліквідності", "little liquidity"),
  };
  const age = (c: Coin) => { const m = Math.max(0, Math.round((now - c.created) / 60_000)); return m < 1 ? t("щойно", "just now") : m < 60 ? t(`${m} хв`, `${m} min`) : t(`${Math.floor(m / 60)} год`, `${Math.floor(m / 60)} h`); };
  const crowd = ({ trades: { buys, sells } }: Coin) => (buys + sells < QUIET ? t("за 5 хв замало угод", "too few trades in 5 min") : t(`за 5 хв ${buys + sells} ${plural(buys + sells, "угода", "угоди", "угод")}, продажів ${Math.round((100 * sells) / (buys + sells))}%`, `${buys + sells} trades in 5 min, ${Math.round((100 * sells) / (buys + sells))}% sells`));
  const { seen, halved, doubled } = outcome(coins, now);
  const group = coins.filter((c) => c.followed);
  const serial = group.filter((c) => c.signs.includes("serial")).length;
  return (
    <Page title={title}>
      <p className="mt-0 max-w-[72ch] text-lg text-soft">{t("Монети, які щойно з'явилися на pump.fun та інших майданчиках Solana. Основний бот їх не купує: у них ще немає історії цін, за якою працюють його правила.", "Coins that have just appeared on pump.fun and other Solana launchpads. The main bot does not buy them: they have no price history for its rules to work with.")}</p>
      {backend instanceof BrowserBackend ? <LabPanel backend={backend} /> : <p className="text-soft">{t("Окремий рахунок для нових монет працює в режимі «Наживо». Його можна ввімкнути в налаштуваннях.", "The separate account for new coins works in live mode, which you can turn on in Settings.")}</p>}
      <h2 className="mb-0 mt-10 text-xl">{t("Щойно створені", "Just created")}</h2>
      <div className="my-6 flex flex-wrap gap-x-14 gap-y-4">
        {([[t("Монет під наглядом", "Coins watched"), group.length], [t("Від серійних творців", "From serial creators"), serial], [t("Втратили половину", "Lost half"), seen ? `${halved} ${t("з", "of")} ${seen}` : "–"], [t("Подвоїлися", "Doubled"), seen ? `${doubled} ${t("з", "of")} ${seen}` : "–"]] as const).map(([k, v]) => <div key={k}><div className="text-soft">{k}</div><div className="num display text-[clamp(24px,3vw,34px)] leading-tight">{v}</div></div>)}
      </div>
      {!seen && <p className="text-soft">{t(`Підсумок з'явиться, коли поспостерігаємо за монетами ${SETTLED_MS / 60_000} хвилин. Не закривайте вкладку й тримайте цю сторінку відкритою.`, `The outcome appears after watching the coins for ${SETTLED_MS / 60_000} minutes. Keep this page open.`)}</p>}
      {failed && <p className="font-semibold text-warn" role="status">{t("Jupiter зараз не відповідає. Пробую ще раз.", "Jupiter is not answering. Trying again.")}</p>}
      {coins.length ? (
        <ul className="m-0 list-none divide-y divide-line border-y border-line p-0" aria-label={title}>
          {coins.slice(0, 40).map((c) => {
            const change = c.first && c.last ? c.last.v / c.first.v - 1 : null;
            return (
              <li key={c.mint} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_auto] sm:items-center">
                <div className="min-w-0"><b className="block truncate text-lg leading-tight">{c.sym}</b><span className="block truncate text-[15px] text-mute">{short(c.mint)}{c.launchpad && ` · ${c.launchpad}`} · {age(c)}</span></div>
                <div className="order-3 col-span-2 text-[15px] text-soft sm:order-none sm:col-span-1">{c.signs.length ? c.signs.map((s) => (s === "serial" ? `${sign[s]} (${num(lang, c.made!, 0)})` : sign[s])).join(", ") : t("явних ознак шахрайства не видно", "no clear signs of a scam")}<span className="num block text-mute">{crowd(c)}</span></div>
                <div className="num text-right"><b className={cx("block", change === null ? "text-mute" : tone(change))}>{change === null ? "–" : signedPct(lang, change, 0)}</b><span className="text-[15px] text-mute">{compact(lang, c.liq)}</span></div>
              </li>
            );
          })}
        </ul>
      ) : !failed && <Empty>{t("Завантажую нові монети…", "Loading new coins…")}</Empty>}
      <p className="text-[15px] text-mute">{t("Відсоток рахуємо від першої ціни, яку побачив цей екран, під ним ліквідність. Перевірка бере дані Jupiter і не бачить, чи заблоковано ліквідність. Відсутність ознак не означає, що монета безпечна. Назви пишуть незнайомці, вірити їм не варто.", "The percentage counts from the first price this screen saw; below it is the liquidity. The check uses Jupiter data and cannot see whether liquidity is locked. No signs does not mean the coin is safe. Names are written by strangers, so do not trust them.")}</p>
    </Page>
  );
}
