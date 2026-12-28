"use client";

import { num, signedPct, signedUsd, usd } from "@/lib/format";
import { useStore } from "./providers";
import { Positions } from "./lists";
import { Equity } from "./terminal";
import { stress } from "@/lib/terminal/review";
import { solPrice, vaultValue, viewMarket } from "./tx-dialogs";
import { Button, cx, Num, Page, Rows, tone } from "./ui";

export function Account() {
  const { t, lang, view, setPanel, linked } = useStore();
  const v = view!;
  const { vault, wallet, net, positions } = v.state;
  const total = vaultValue(v);
  const gain = total - net;
  const sol = solPrice(v);
  const crash = stress(v.state, viewMarket(v));
  const held = positions.reduce((a, p) => a + p.units * (v.rows.find((r) => r.mint === p.mint)?.price ?? p.entry), 0);
  const parts = vault ? ([["USDC", vault.USDC, "#a084ff"], ["SOL", vault.SOL * sol, "#4a90e0"], [t("Позиції", "Positions"), held, "#d97f4e"]] as const).filter(([, x]) => x > 0.005) : [];
  return (
    <Page title={t("Особистий сейф", "Personal vault")} action={<div className="flex gap-3"><Button onClick={() => setPanel("deposit")}>{t("Поповнити", "Fund")}</Button><Button look="quiet" disabled={!vault || total < 0.01} onClick={() => setPanel("withdraw")}>{t("Вивести", "Withdraw")}</Button></div>}>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <p className="m-0 text-soft">{t("Віртуальні гроші, реальні ціни", "Virtual money, real prices")}</p>
          <p className="display m-0 text-[clamp(34px,6vw,58px)] font-medium leading-tight" data-testid="total"><Num value={total} format={(n) => usd(lang, n)} /></p>
          {vault && <p className={cx("num m-0 text-lg font-semibold", tone(gain))}>{signedUsd(lang, gain)} {net > 0 && `(${signedPct(lang, gain / net)})`} <span className="font-normal text-soft">{t("від внесеного", "against deposits")}</span></p>}
          {vault ? <div className="mt-6"><Equity view={v} height={260} /></div> : <p className="max-w-[60ch] text-lg text-soft">{t("Сейф порожній. Перенесіть у нього частину віртуальних 10 000 USDC, запустіть бота й подивіться, як він торгує.", "The vault is empty. Move part of the virtual 10,000 USDC into it, start the bot and watch it trade.")}</p>}
        </section>
        <section className="grid content-start gap-8">
          {parts.length > 0 && (
            <div>
              <h2 className="m-0 mb-3 text-lg">{t("З чого складається", "What it holds")}</h2>
              <div className="flex h-3 gap-0.5" aria-hidden>{parts.map(([k, x, c]) => <span key={k} className="rounded-sm" style={{ width: `${(x / total) * 100}%`, background: c }} />)}</div>
              <Rows rows={parts.map(([k, x, c]) => ({ label: k, value: <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: c }} />{usd(lang, x)}</span> }))} />
            </div>
          )}
          <div><h2 className="m-0 mb-1 text-lg">{t("Віртуальний гаманець", "Virtual wallet")}</h2><Rows rows={[{ label: "USDC", value: num(lang, wallet.USDC) }, { label: "SOL", value: num(lang, wallet.SOL, 4) }, ...Object.values(wallet.tokens).map((x) => ({ label: x.sym, value: num(lang, x.units, 4) }))]} /></div>
          <div>
            <h2 className="m-0 mb-1 text-lg">{t("Справжній гаманець", "Real wallet")}</h2>
            <p className="mt-1 text-soft">{linked ? t("Підключено для перегляду. Бот до нього доступу не має.", "Connected for viewing. The bot has no access to it.") : t("Підключіть Phantom, щоб бачити адресу й баланс. Торгівля лишається віртуальною.", "Connect Phantom to see your address and balance. Trading stays virtual.")}</p>
            <Button look="quiet" onClick={() => setPanel("wallet")}>{linked ? t("Показати баланс", "Show balance") : t("Підключити гаманець", "Connect wallet")}</Button>
          </div>
        </section>
      </div>
      {vault && total > 0.01 && (
        <section className="mt-10">
          <h2 className="m-0 mb-1 text-lg">{t("Якщо всі токени впадуть на 20% за день", "If every token falls 20% in a day")}</h2>
          <div className="num grid gap-x-12 sm:grid-cols-2">
            {([[t("Стопи встигли спрацювати", "Stops fired in time"), crash.stops], [t("Ціна перескочила стопи", "The price jumped over the stops"), crash.gap]] as const).map(([k, x]) => <p key={k} className="my-2"><span className="block text-soft">{k}</span><b className="text-xl">{usd(lang, x)}</b> <span className={cx("font-semibold", tone(x - total))}>{signedPct(lang, x / crash.before - 1)}</span></p>)}
          </div>
          <p className="m-0 max-w-[75ch] text-soft">{t("Другий випадок гірший: продаж відбувається вже після падіння, а вплив на ціну взято втричі більший за звичний.", "The second case is worse: the sale happens after the fall, with three times the usual price impact.")}</p>
        </section>
      )}
      {vault && <section className="mt-10"><h2 className="m-0 mb-2 text-lg">{t("Відкриті позиції", "Open positions")}</h2><div className="-mx-4 border-y border-line"><Positions view={v} /></div></section>}
    </Page>
  );
}
