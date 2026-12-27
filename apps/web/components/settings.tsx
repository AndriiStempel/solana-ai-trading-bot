"use client";

import Link from "next/link";
import * as engine from "@/lib/demo/engine";
import { tokens } from "@/lib/format";
import { useStore } from "./providers";
import { Button, Coin, Panel, Switch, Tabs } from "./ui";

export function Settings() {
  const { t, s, lang, setLang, notify, setNotify, failNext, setFailNext, reset, request } = useStore();
  const items = engine.heldItems(s);
  return (
    <div className="grid gap-4">
      <h1 className="m-0 text-3xl font-semibold">{t("Налаштування", "Settings")}</h1>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={t("Гаманець", "Wallet")}>
          <p className="mt-0">{t("Підключено демо-гаманець", "Demo wallet connected")}</p>
          <ul className="m-0 mb-4 grid list-none gap-2 p-0">
            {engine.heldItems({ ...s, vault: s.wallet }).map(({ sym, units }) => <li key={sym} className="num flex items-center gap-3"><Coin sym={sym} size={26} />{tokens(lang, sym, units)}</li>)}
          </ul>
          <p className="mb-0 text-[15px] text-mute">{t("Phantom підключимо на етапі devnet. Ми ніколи не попросимо seed-фразу чи приватний ключ.", "Phantom arrives in the devnet stage. We will never ask for a seed phrase or private key.")}</p>
        </Panel>
        <Panel title={t("Мова", "Language")}>
          <Tabs label={t("Мова", "Language")} value={lang} onChange={setLang} items={[["uk", "Українська"], ["en", "English"]]} />
        </Panel>
        <Panel title={t("Сповіщення на сайті", "In-app notifications")}>
          <Switch label={t("Угоди бота", "Bot trades")} checked={notify.trades} onChange={(trades) => setNotify({ ...notify, trades })} />
          <Switch label={t("Ваші транзакції", "Your transactions")} checked={notify.transfers} onChange={(transfers) => setNotify({ ...notify, transfers })} />
        </Panel>
        <Panel title={t("Сейф", "Vault")}>
          {s.vault ? (
            <>
              <p className="mt-0 text-soft">{t("Закриття поверне всі токени та заставу за сейф на ваш гаманець і зупинить бота.", "Closing returns every token and the rent deposit to your wallet, and stops the bot.")}</p>
              <Button look="danger" onClick={() => request({
                title: t("Закрити сейф", "Close the vault"),
                lines: [...items.map((h) => ({ label: h.sym, value: tokens(lang, h.sym, h.units) })), { label: t("Застава", "Rent deposit"), value: tokens(lang, "SOL", engine.VAULT_RENT) }, { label: t("Куди", "To"), value: t("Ваш гаманець", "Your wallet") }, { label: t("Комісія мережі", "Network fee"), value: tokens(lang, "SOL", engine.NETWORK_FEE) }],
                note: t("Токени з відкритих позицій надійдуть як є, без продажу. Новий сейф можна створити будь-коли.", "Tokens from open positions arrive as they are, unsold. You can create a new vault at any time."),
                cta: t("Перейти до підпису", "Continue to signature"), done: t("Сейф закрито, кошти на гаманці", "Vault closed; funds are in your wallet"), apply: (st, at) => engine.closeVault(st, at),
              })}>{t("Закрити сейф", "Close the vault")}</Button>
            </>
          ) : <p className="m-0 text-soft">{t("Сейф з'явиться після першого поповнення.", "The vault appears after your first deposit.")}</p>}
        </Panel>
        <Panel title={t("Керування демо", "Demo controls")} className="lg:col-span-2">
          <Switch label={t("Наступна транзакція не пройде", "Next transaction fails")} hint={t("Щоб побачити, як виглядає помилка мережі", "To see how a network error looks")} checked={failNext} onChange={setFailNext} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button look="quiet" onClick={() => reset(true)}>{t("Заповнити 30 днями історії", "Fill with 30 days of history")}</Button>
            <Button look="quiet" onClick={() => reset(false)}>{t("Почати з порожнього рахунку", "Start with an empty account")}</Button>
          </div>
        </Panel>
      </div>
      <p className="m-0"><Link href="/" className="text-violet">{t("Як це працює, безпека, комісії та ризики", "How it works, security, fees and risks")}</Link></p>
    </div>
  );
}
