"use client";

import { CandlestickChart, Ellipsis, LayoutDashboard, List, OctagonX, Pause, Play, RotateCcw, Sparkles, ArrowLeftRight, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { View } from "@/lib/client/backend";
import { BrowserBackend } from "@/lib/client/market";
import { ReplayBackend, SPEEDS } from "@/lib/client/replay";
import { WALLET_ON } from "@/lib/flags";
import { dateTime, num, short, usd } from "@/lib/format";
import { STYLE, phaseText } from "@/lib/terminal/text";
import { useStore, type PhoneTab } from "./providers";
import { StartWindow } from "./start";
import { Dialogs, vaultValue } from "./tx-dialogs";
import { Button, cx, Num } from "./ui";

/** Five dots at different heights: a candle chart and the particles of the core in one mark. */
export function Mark({ size = 30 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="7" fill="#6c4ddb" /><g fill="#f3eae0"><circle cx="7" cy="21" r="2" /><circle cx="12" cy="15" r="2.4" /><circle cx="24.500" cy="9" r="2.200" /></g><circle cx="18" cy="19.500" r="4.200" fill="#ffb48c" /></svg>;
}
export const Logo = () => <span className="display inline-flex items-center gap-2.5 text-[15px] font-medium text-ink"><Mark />AI Trading Bot</span>;

const PHASE_DOT = { off: "bg-mute", wait: "bg-violet", scan: "bg-ink", think: "bg-peach", hold: "bg-gain" };

function StopControl({ view }: { view: View }) {
  const { t, act, say, backend, setPanel } = useStore();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { running, vault, positions } = view.state;
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && setOpen(false);
    addEventListener("pointerdown", off);
    addEventListener("keydown", off);
    return () => {
      removeEventListener("pointerdown", off);
      removeEventListener("keydown", off);
    };
  }, [open]);
  if (!vault && backend instanceof BrowserBackend) return <Button className="!min-h-10 !px-4" onClick={() => setPanel("start")}>{t("Запустити", "Start", "Запустить")}</Button>;
  if (!vault) return <Button className="!min-h-10 !px-4" onClick={() => setPanel("deposit")}>{t("Поповнити", "Fund", "Пополнить")}</Button>;
  const item = "block w-full rounded-md px-3 py-2.5 text-left hover:bg-line";
  return (
    <div ref={box} className="relative flex gap-2">
      {!running && <Button className="!min-h-10 !px-3 sm:!px-4" aria-label={t("Запустити", "Start", "Запустить")} onClick={() => void act({ type: "run", on: true })}><Play size={17} aria-hidden /><span className={positions.length > 0 ? "hidden sm:inline" : undefined}>{t("Запустити", "Start", "Запустить")}</span></Button>}
      {(running || positions.length > 0) && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-10 items-center gap-2 rounded-md bg-loss px-3 font-bold sm:px-4 text-bg hover:bg-[#ff7d95]"><OctagonX size={18} aria-hidden />{t("Стоп", "Stop", "Стоп")}</button>}
      {open && (
        <div className="absolute right-0 top-12 z-40 w-72 rounded-lg border border-line bg-raised p-1.5 shadow-xl shadow-bg">
          {running && <button type="button" className={item} onClick={() => { setOpen(false); void act({ type: "run", on: false }).then((ok) => ok && say("plain", t("Нових угод не буде. Стопи відкритих позицій працюють.", "No new trades. Stops on open positions keep working.", "Новых сделок не будет. Стопы открытых позиций работают."))); }}><b className="block">{t("Не відкривати нові угоди", "Stop opening new trades", "Не открывать новые сделки")}</b><span className="text-[15px] text-soft">{t("Відкриті позиції залишаться під stop-loss", "Open positions stay under their stop-loss", "Открытые позиции останутся под stop-loss")}</span></button>}
          {positions.length > 0 && <button type="button" className={item} onClick={() => { setOpen(false); void act({ type: "closeAll" }).then((ok) => ok && (backend!.view()?.state.positions.length ? say("loss", t("Бот зупинений. Монети, для яких зараз немає ціни, лишилися відкритими.", "The bot is stopped. Coins without a price right now stay open.", "Бот остановлен. Монеты, для которых сейчас нет цены, остались открытыми.")) : say("plain", t("Усе закрито в USDC, бот зупинений.", "Everything is closed to USDC and the bot is stopped.", "Всё закрыто в USDC, бот остановлен.")))); }}><b className="block text-loss">{t(`Закрити все (${positions.length})`, `Close everything (${positions.length})`, `Закрыть всё (${positions.length})`)}</b><span className="text-[15px] text-soft">{t("Продати в USDC за ринком і зупинити бота", "Sell to USDC at market and stop the bot", "Продать в USDC по рынку и остановить бота")}</span></button>}
        </div>
      )}
    </div>
  );
}

/** Always in sight on every page of the terminal: no real money is traded here. */
const PaperBadge = () => <b data-testid="paper" className="shrink-0 rounded bg-peach px-2 py-0.5 text-[13px] text-bg">Paper Trading</b>;

function Strip({ view }: { view: View }) {
  const { t, lang, backend } = useStore();
  if (backend instanceof ReplayBackend) {
    return (
      <div className="no-bar flex h-10 items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-line bg-peach-deep px-4 text-[15px]">
        <button type="button" onClick={() => (backend.ended ? backend.restart() : backend.set({ playing: !backend.playing }))} aria-label={backend.ended ? t("Повторити запис", "Replay the recording", "Повторить запись") : backend.playing ? t("Пауза запису", "Pause the recording", "Пауза записи") : t("Продовжити запис", "Resume the recording", "Продолжить запись")} className="grid size-9 shrink-0 place-items-center rounded-md text-peach hover:bg-line">{backend.ended ? <RotateCcw size={17} /> : backend.playing ? <Pause size={17} /> : <Play size={17} />}</button>
        <PaperBadge />
        <span className="num"><b className="text-peach">{t("Запис реального ринку", "Recording of the real market", "Запись реального рынка")}</b> <span data-testid="clock">{dateTime(lang, view.now)}</span></span>
        <span role="group" aria-label={t("Швидкість", "Speed", "Скорость")} className="flex">{SPEEDS.map((s) => <button key={s} type="button" aria-pressed={backend.speed === s} onClick={() => backend.set({ speed: s })} className={cx("num min-h-9 rounded-md px-2 font-semibold", backend.speed === s ? "text-ink" : "text-mute hover:text-ink")}>×{s}</button>)}</span>
        <span className="text-soft">{backend.ended ? t("Запис закінчився.", "The recording has ended.", "Запись закончилась.") : t("Угоди вирішують правила.", "Rules decide the trades.", "Сделки решают правила.")}</span>
      </div>
    );
  }
  const here = backend instanceof BrowserBackend;
  const tradable = view.rows.filter((r) => !r.block).length;
  const bad = view.problem === "elsewhere" ? t("Бот працює в іншій вкладці. Щоб повернути його сюди, оновіть сторінку.", "The bot is running in another tab. Refresh this page to bring it back here.", "Бот работает в другой вкладке. Чтобы вернуть его сюда, обновите страницу.") : view.problem === "offline" ? t("Немає зв'язку із сервером. Дані на екрані застаріли.", "The server is unreachable. What you see is out of date.", "Нет связи с сервером. Данные на экране устарели.") : /^(claude|grok):/.test(view.problem ?? "") ? t("Модель AI не відповіла, тож цикл пройшов без угод.", "The AI model did not answer, so the cycle made no trades.", "Модель AI не ответила, поэтому цикл прошёл без сделок.") : view.problem ? t("Джерело даних відповідає з перебоями. За застарілими цінами бот не торгує.", "A data source is struggling. The bot does not trade on stale prices.", "Источник данных отвечает с перебоями. По устаревшим ценам бот не торгует.") : null;
  return (
    <div className="no-bar flex h-10 items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-line px-4 text-[15px] text-soft">
      <PaperBadge />
      <span><b className="text-gain">{t("Наживо", "Live", "Вживую")}</b> {t("ціни Jupiter", "Jupiter prices", "цены Jupiter")}</span>
      <span>{view.analyst !== "rules" ? t("Рішення:", "Decisions:", "Решения:") + (view.analyst === "grok" ? " Grok" : " Claude") : here ? `${t("Рішення: правила, без AI-моделі", "Decisions: rules, no AI model", "Решения: правила, без AI-модели")}. ${t("Стиль:", "Style:", "Стиль:")} ${t(...STYLE[view.state.limits.style].name)}. ${t("Працює, поки сторінку відкрито", "Works while this page is open", "Работает, пока страница открыта")}` : t("Рішення: правила, ключ AI не задано", "Decisions: rules, no AI key set", "Решения: правила, ключ AI не задан")}</span>
      {view.pending > 0 && <span className="num">{t(`Готово пар: ${tradable - view.pending} з ${tradable}, решта завантажується`, `Pairs ready: ${tradable - view.pending} of ${tradable}, the rest are loading`, `Готово пар: ${tradable - view.pending} из ${tradable}, остальные загружаются`)}</span>}
      {bad && <span className="font-semibold text-warn">{bad}</span>}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { t, lang, view, failed, setPanel, linked, tab, setTab, setRadar } = useStore();
  const path = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path, tab]);
  const pages: [string, string][] = ([["/overview", t("Огляд", "Overview", "Обзор")], ["/terminal", t("Термінал", "Terminal", "Терминал")], ["/fresh", t("Нові монети", "New coins", "Новые монеты")], ["/account", t("Сейф", "Vault", "Сейф")], ["/results", t("Перевірка", "Backtest", "Проверка")], ["/simulator", t("Що як", "What-if", "Что если")], ["/leverage", t("Бот із плечем", "Leverage bot", "Бот с плечом")], ["/history", t("Історія", "History", "История")], ["/settings", t("Налаштування", "Settings", "Настройки")]] as [string, string][]).filter(([href]) => WALLET_ON || href !== "/account");
  const phone: [PhoneTab, string, LucideIcon][] = [["chart", t("Графік", "Chart", "График"), CandlestickChart], ["pairs", t("Пари", "Pairs", "Пары"), List], ["ai", t("Бот", "Bot", "Бот"), Sparkles], ["trades", t("Угоди", "Trades", "Сделки"), ArrowLeftRight]];
  const terminal = path === "/terminal";
  const value = view ? vaultValue(view) : 0;
  return (
    <div style={{ "--top": "98px" } as React.CSSProperties}>
      <header className="sticky top-0 z-30 bg-bg">
        <div className="flex h-[58px] items-center gap-3 border-b border-line px-3 sm:px-4">
          <Link href="/" className="shrink-0 no-underline" aria-label={t("AI Trading Bot, головна", "AI Trading Bot, home", "AI Trading Bot, главная")}><Mark /></Link>
          <nav aria-label={t("Розділи", "Sections", "Разделы")} className="hidden h-full wide:flex">
            {pages.map(([href, name]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={cx("flex items-center border-b-2 px-3 font-semibold no-underline", path === href ? "border-violet text-ink" : "border-transparent text-soft hover:text-ink")}>{name}</Link>)}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            {view && (
              <>
                <span className="hidden items-center gap-2 text-soft xl:flex"><span className={cx("size-2 rounded-full", PHASE_DOT[view.phase])} aria-hidden />{phaseText(t, view.phase)}</span>
                {WALLET_ON && (
                  <>
                    <Link href="/account" className="text-right leading-tight text-ink no-underline"><span className="block text-[13px] text-mute">{t("Сейф", "Vault", "Сейф")}</span><Num value={value} format={(n) => usd(lang, n)} className="font-bold" /></Link>
                    <button type="button" onClick={() => setPanel("wallet")} aria-label={linked ? t("Гаманець підключено", "Wallet connected", "Кошелёк подключён") : t("Підключити гаманець", "Connect wallet", "Подключить кошелёк")} className="num flex min-h-10 items-center gap-2 rounded-md bg-raised px-3 font-semibold hover:bg-line"><Wallet size={18} className={linked ? "text-gain" : "text-soft"} aria-hidden /><span className="hidden sm:inline">{linked ? `${short(linked.address)}${linked.balance ? ` · ${num(lang, linked.balance.SOL, 3)} SOL` : ""}` : t("Підключити гаманець", "Connect wallet", "Подключить кошелёк")}</span></button>
                  </>
                )}
                <StopControl view={view} />
              </>
            )}
          </div>
        </div>
        {view ? <Strip view={view} /> : <div className="h-10 border-b border-line" />}
      </header>
      <main>
        {view ? children : failed ? <p className="p-8">{t("Не вдалося завантажити запис ринку. Оновіть сторінку.", "The market recording did not load. Refresh the page.", "Не удалось загрузить запись рынка. Обновите страницу.")}</p> : <div className="grid gap-4 p-6" role="status" aria-label={t("Завантаження", "Loading", "Загрузка")}><div className="skeleton h-10 w-64" /><div className="skeleton h-[60dvh]" /></div>}
      </main>
      <nav aria-label={t("Нижнє меню", "Bottom menu", "Нижнее меню")} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] wide:hidden">
        {more && <div className="grid border-b border-line px-2 py-1">{pages.slice(2).map(([href, name]) => <Link key={href} href={href} onClick={() => setMore(false)} className="flex min-h-12 items-center px-3 text-lg font-semibold text-ink no-underline">{name}</Link>)}</div>}
        <div className="grid h-16 grid-cols-6">
          <Link href="/overview" onClick={() => setMore(false)} aria-current={path === "/overview" ? "page" : undefined} className={cx("flex flex-col items-center justify-center gap-0.5 text-sm no-underline", path === "/overview" ? "text-peach" : "text-soft")}><LayoutDashboard size={22} aria-hidden />{t("Огляд", "Overview", "Обзор")}</Link>
          {phone.map(([k, name, Icon]) => <Link key={k} href="/terminal" onClick={() => (setTab(k), setMore(false), setRadar(false))} aria-current={terminal && tab === k ? "page" : undefined} className={cx("flex flex-col items-center justify-center gap-0.5 text-sm no-underline", terminal && tab === k ? "text-peach" : "text-soft")}><Icon size={22} aria-hidden />{name}</Link>)}
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={cx("flex flex-col items-center justify-center gap-0.5 text-sm", !terminal && path !== "/overview" ? "text-peach" : "text-soft")}><Ellipsis size={22} aria-hidden />{t("Ще", "More", "Ещё")}</button>
        </div>
      </nav>
      <Dialogs />
      <StartWindow />
    </div>
  );
}
