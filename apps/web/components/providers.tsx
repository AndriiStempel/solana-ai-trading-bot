"use client";

import { MoneyError } from "@/lib/terminal/engine";
import type { Wallet } from "@wallet-standard/base";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Backend, View } from "@/lib/client/backend";
import { LiveBackend } from "@/lib/client/live";
import { BrowserBackend } from "@/lib/client/market";
import { recording, ReplayBackend } from "@/lib/client/replay";
import * as wallets from "@/lib/client/wallet";
import { signedUsd, type Lang } from "@/lib/format";
import type { Action } from "@/lib/terminal/actions";
import { exitText, type T } from "@/lib/terminal/text";
import { SOL_MINT } from "@/lib/terminal/world";

export type Source = "live" | "replay";
export type PhoneTab = "chart" | "pairs" | "ai" | "trades";
export type Panel = "deposit" | "withdraw" | "wallet" | "start" | null;
export type Linked = { wallet: Wallet; address: string; balance: wallets.Balance | null; failed: boolean };
/** Asks Claude for JSON. Present only where the page is hosted with that ability. */
export type AskClaude = (prompt: string) => Promise<unknown>;

type Store = {
  t: T; lang: Lang; setLang: (l: Lang) => void;
  source: Source; setSource: (s: Source) => void; onlyReplay: boolean; framed: boolean; snapshotUrl: string;
  backend: Backend | null; view: View | null; failed: boolean;
  act: (a: Action) => Promise<boolean>;
  pick: string; setPick: (mint: string) => void;
  radar: boolean; setRadar: (v: boolean) => void;
  tab: PhoneTab; setTab: (v: PhoneTab) => void;
  panel: Panel; setPanel: (p: Panel) => void;
  linked: Linked | null; link: (w: Wallet) => Promise<void>; unlink: () => void; refreshBalance: () => void;
  ask: AskClaude | null;
  say: (tone: Tone, text: string) => void;
};
type Tone = "gain" | "loss" | "plain";

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

const PREFS = "tradbot-prefs-v3";
const readPrefs = (): { language?: Lang; source?: Source; wallet?: string } => {
  try {
    return JSON.parse(localStorage.getItem(PREFS) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
const writePrefs = (change: object) => {
  try {
    localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), ...change }));
  } catch {
    /* Storage is off: choices last until the page closes. */
  }
};

/** hosted: a public copy, where each visitor's bot runs in their own browser on live prices. framed: the static page inside a frame that wallets cannot reach. */
export function Providers({ children, hosted = false, framed = false, ask = null }: { children: ReactNode; hosted?: boolean; framed?: boolean; ask?: AskClaude | null }) {
  const onlyReplay = framed;
  const snapshotUrl = framed ? "snapshot.json" : "/snapshot.json";
  const [lang, setLangState] = useState<Lang>("en");
  const [source, setSourceState] = useState<Source | null>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState(SOL_MINT);
  const [radar, setRadar] = useState(false);
  const [tab, setTab] = useState<PhoneTab>("chart");
  const [panel, setPanel] = useState<Panel>(null);
  const [linked, setLinked] = useState<Linked | null>(null);
  const [toasts, setToasts] = useState<{ id: number; tone: Tone; text: string }[]>([]);
  const t = useCallback<T>((uk, en, ru) => ({ uk, en, ru })[lang], [lang]);

  const say = useCallback((tone: Tone, text: string) => {
    const id = Math.random();
    setToasts((all) => [...all.slice(-2), { id, tone, text }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 5000);
  }, []);

  const tr = useRef(t);
  tr.current = t;

  useEffect(() => {
    const p = readPrefs();
    if (p.language === "ru" || p.language === "uk") setLangState(p.language);
    setSourceState(onlyReplay || p.source === "replay" ? "replay" : "live");
  }, [onlyReplay]);
  useEffect(() => void (document.documentElement.lang = lang), [lang]);

  useEffect(() => {
    if (!source) return;
    let live = true;
    let made: Backend | null = null;
    setView(null);
    setBackend(null);
    setFailed(false);
    const start = (b: Backend) => {
      made = b;
      b.subscribe(() => setView(b.view()));
      setBackend(b);
      setView(b.view());
    };
    if (source === "live" && hosted) {
      const b = new BrowserBackend();
      start(b);
      if (b.resumes) say("plain", tr.current("Бот продовжує торгувати на поточних цінах. Режим Paper Trading.", "The bot goes on trading at current prices in Paper Trading mode.", "Бот продолжает торговать по текущим ценам. Режим Paper Trading."));
    } else if (source === "live") start(new LiveBackend());
    else recording(snapshotUrl).then((rec) => {
      if (!live) return;
      const b = new ReplayBackend(rec);
      start(b);
      if (b.greets) say("plain", tr.current("Бот запустився і торгує на записі ринку. Режим Paper Trading.", "The bot has started and trades on a market recording in Paper Trading mode.", "Бот запустился и торгует на записи рынка. Режим Paper Trading."));
    }).catch(() => live && setFailed(true));
    return () => {
      live = false;
      made?.stop();
    };
  }, [source, hosted, snapshotUrl, say]);

  /* Announce what the bot did since the last view. The first view only sets the mark. */
  const seen = useRef<{ mode: string; closed: string | undefined; opened: number } | null>(null);
  useEffect(() => {
    if (!view) return void (seen.current = null);
    const { closed, positions } = view.state;
    const opened = positions.reduce((a, p) => Math.max(a, p.openedAt), 0);
    const was = seen.current;
    seen.current = { mode: view.mode, closed: closed[0]?.id, opened };
    if (!was || was.mode !== view.mode) return;
    if (closed[0] && closed[0].id !== was.closed && closed[0].reason !== "manual" && closed[0].reason !== "withdraw") say(closed[0].pnl >= 0 ? "gain" : "loss", `${closed[0].sym}: ${exitText(t, closed[0].reason).toLowerCase()}, ${signedUsd(lang, closed[0].pnl)}`);
    else if (opened > was.opened) say("plain", t(`Бот купив ${positions[0].sym}`, `The bot bought ${positions[0].sym}`, `Бот купил ${positions[0].sym}`));
  }, [view, say, t, lang]);

  const loadBalance = useCallback((address: string) => {
    wallets.balance(address).then(
      (balance) => setLinked((l) => (l?.address === address ? { ...l, balance, failed: false } : l)),
      () => setLinked((l) => (l?.address === address ? { ...l, failed: true } : l)),
    );
  }, []);
  const accept = useCallback((wallet: Wallet, address: string) => {
    setLinked({ wallet, address, balance: null, failed: false });
    writePrefs({ wallet: wallet.name });
    loadBalance(address);
  }, [loadBalance]);

  /* A wallet connected before returns on its own if it still trusts this site; no window opens. */
  useEffect(() => {
    if (framed) return;
    const name = readPrefs().wallet;
    if (!name) return;
    let done = false;
    const again = () => {
      const w = wallets.solanaWallets().find((x) => x.name === name);
      if (!w || done) return;
      done = true;
      wallets.connect(w, true).then((a) => a && accept(w, a)).catch(() => {});
    };
    again();
    return wallets.onWallets(again);
  }, [framed, accept]);
  const current = linked?.wallet;
  useEffect(() => {
    if (!current) return;
    return wallets.onAccount(current, (a) => (a ? accept(current, a) : setLinked(null)));
  }, [current, accept]);

  const store = useMemo<Store>(() => ({
    t, lang, source: source ?? "live", onlyReplay, framed, snapshotUrl, backend, view, failed, pick, setPick, radar, setRadar, tab, setTab, panel, setPanel, linked, say, ask,
    setLang: (l) => (setLangState(l), writePrefs({ language: l })),
    setSource: (s) => (setSourceState(s), writePrefs({ source: s })),
    act: async (a) => {
      try {
        await backend!.act(a);
        return true;
      } catch (e) {
        if (e instanceof MoneyError && e.code === "price") say("loss", t("Для цієї монети зараз немає ціни, тож продати її чесно не можна. Спробуйте за хвилину.", "There is no price for this coin right now, so it cannot be sold honestly. Try again in a minute.", "Для этой монеты сейчас нет цены, поэтому честно продать её нельзя. Попробуйте через минуту."));
        else say("loss", t("Дію не виконано. Перевірте суму та спробуйте ще раз.", "That did not go through. Check the amount and try again.", "Действие не выполнено. Проверьте сумму и попробуйте ещё раз."));
        return false;
      }
    },
    link: async (w) => {
      const address = await wallets.connect(w);
      if (address) accept(w, address);
    },
    unlink: () => {
      if (linked) void wallets.disconnect(linked.wallet).catch(() => {});
      writePrefs({ wallet: undefined });
      setLinked(null);
    },
    refreshBalance: () => linked && loadBalance(linked.address),
  }), [t, lang, source, onlyReplay, framed, snapshotUrl, backend, view, failed, pick, radar, tab, panel, linked, say, ask, accept, loadBalance]);

  return (
    <Ctx.Provider value={store}>
      <MotionConfig reducedMotion="user">
        {children}
        <div className="pointer-events-none fixed inset-x-4 top-16 z-40 flex flex-col items-end gap-2" role="status">
          <AnimatePresence>
            {toasts.map((x) => (
              <motion.div key={x.id} layout initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }} className="max-w-sm rounded-md border border-line bg-raised px-4 py-2.5">
                <span className={`mr-2 inline-block size-2 rounded-full ${x.tone === "gain" ? "bg-gain" : x.tone === "loss" ? "bg-loss" : "bg-peach"}`} />{x.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </MotionConfig>
    </Ctx.Provider>
  );
}
