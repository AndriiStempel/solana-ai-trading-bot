"use client";

import Link from "next/link";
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
  const parts = vault ? ([["USDC", vault.USDC, "#a084ff"], ["SOL", vault.SOL * sol, "#4a90e0"], [t("Позиції", "Positions", "Позиции"), held, "#d97f4e"]] as const).filter(([, x]) => x > 0.005) : [];
  return (
    <Page title={t("Особистий сейф", "Personal vault", "Личный сейф")} action={<div className="flex gap-3"><Button onClick={() => setPanel("deposit")}>{t("Поповнити", "Fund", "Пополнить")}</Button><Button look="quiet" disabled={!vault || total < 0.01} onClick={() => setPanel("withdraw")}>{t("Вивести", "Withdraw", "Вывести")}</Button></div>}>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <p className="m-0 text-soft">{t("Віртуальні гроші, реальні ціни", "Virtual money, real prices", "Виртуальные деньги, реальные цены")}</p>
          <p className="display m-0 text-[clamp(34px,6vw,58px)] font-medium leading-tight" data-testid="total"><Num value={total} format={(n) => usd(lang, n)} /></p>
          {vault && <p className={cx("num m-0 text-lg font-semibold", tone(gain))}>{signedUsd(lang, gain)} {net > 0 && `(${signedPct(lang, gain / net)})`} <span className="font-normal text-soft">{t("від внесеного", "against deposits", "от внесённого")}</span></p>}
          {vault ? <div className="mt-6"><Equity view={v} height={260} /></div> : <p className="max-w-[60ch] text-lg text-soft">{t("Сейф порожній. Перенесіть у нього частину віртуальних 10 000 USDC, запустіть бота й подивіться, як він торгує.", "The vault is empty. Move part of the virtual 10,000 USDC into it, start the bot and watch it trade.", "Сейф пуст. Перенесите в него часть виртуальных 10 000 USDC, запустите бота и посмотрите, как он торгует.")}</p>}
        </section>
        <section className="grid content-start gap-8">
          {parts.length > 0 && (
            <div>
              <h2 className="m-0 mb-3 text-lg">{t("З чого складається", "What it holds", "Из чего состоит")}</h2>
              <div className="flex h-3 gap-0.5" aria-hidden>{parts.map(([k, x, c]) => <span key={k} className="rounded-sm" style={{ width: `${(x / total) * 100}%`, background: c }} />)}</div>
              <Rows rows={parts.map(([k, x, c]) => ({ label: k, value: <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: c }} />{usd(lang, x)}</span> }))} />
            </div>
          )}
          <div><h2 className="m-0 mb-1 text-lg">{t("Віртуальний гаманець", "Virtual wallet", "Виртуальный кошелёк")}</h2><Rows rows={[{ label: "USDC", value: num(lang, wallet.USDC) }, { label: "SOL", value: num(lang, wallet.SOL, 4) }, ...Object.values(wallet.tokens).map((x) => ({ label: x.sym, value: num(lang, x.units, 4) }))]} /></div>
          <div>
            <h2 className="m-0 mb-1 text-lg">{t("Справжній гаманець", "Real wallet", "Настоящий кошелёк")}</h2>
            <p className="mt-1 text-soft">{linked ? t("Підключено для перегляду. Бот до нього доступу не має.", "Connected for viewing. The bot has no access to it.", "Подключён для просмотра. У бота нет к нему доступа.") : t("Підключіть Phantom, щоб бачити адресу й баланс. Торгівля лишається віртуальною.", "Connect Phantom to see your address and balance. Trading stays virtual.", "Подключите Phantom, чтобы видеть адрес и баланс. Торговля остаётся виртуальной.")}</p>
            <Button look="quiet" onClick={() => setPanel("wallet")}>{linked ? t("Показати баланс", "Show balance", "Показать баланс") : t("Підключити гаманець", "Connect wallet", "Подключить кошелёк")}</Button>
            <p className="mb-0 mt-4 text-soft">{t("Контракт сейфа вже працює в тестовій мережі.", "The vault contract already runs on the test network.", "Контракт сейфа уже работает в тестовой сети.")} <Link href="/devnet">{t("Відкрити тестовий сейф", "Open the test vault", "Открыть тестовый сейф")}</Link></p>
          </div>
        </section>
      </div>
      {vault && total > 0.01 && (
        <section className="mt-10">
          <h2 className="m-0 mb-1 text-lg">{t("Якщо всі токени впадуть на 20% за день", "If every token falls 20% in a day", "Если все токены упадут на 20% за день")}</h2>
          <div className="num grid gap-x-12 sm:grid-cols-2">
            {([[t("Стопи встигли спрацювати", "Stops fired in time", "Стопы успели сработать"), crash.stops], [t("Ціна перескочила стопи", "The price jumped over the stops", "Цена перескочила стопы"), crash.gap]] as const).map(([k, x]) => <p key={k} className="my-2"><span className="block text-soft">{k}</span><b className="text-xl">{usd(lang, x)}</b> <span className={cx("font-semibold", tone(x - total))}>{signedPct(lang, x / crash.before - 1)}</span></p>)}
          </div>
          <p className="m-0 max-w-[75ch] text-soft">{t("Другий випадок гірший: продаж відбувається вже після падіння, а вплив на ціну взято втричі більший за звичний.", "In the second case the sale happens after the fall, with three times the usual price impact.", "Во втором случае продажа происходит уже после падения, а влияние на цену взято втрое больше обычного.")}</p>
        </section>
      )}
      {vault && <section className="mt-10"><h2 className="m-0 mb-2 text-lg">{t("Відкриті позиції", "Open positions", "Открытые позиции")}</h2><div className="-mx-4 border-y border-line"><Positions view={v} /></div></section>}
    </Page>
  );
}
