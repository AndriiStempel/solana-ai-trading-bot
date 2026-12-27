"use client";

import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as engine from "@/lib/demo/engine";
import type { Lang } from "@/lib/format";
import { signedUsd, tokens } from "@/lib/format";
import { reasonText } from "@/lib/text";

export type T = (uk: string, en: string) => string;
export type Phase = "review" | "wallet" | "signed" | "sent" | "confirmed" | "finalized" | "rejected" | "failed";
export type Notify = { trades: boolean; transfers: boolean };
export type TxRequest = {
  title: string;
  lines: { label: string; value: ReactNode }[];
  note?: ReactNode;
  cta: string;
  done: string;
  apply: (s: engine.DemoState, now: number) => engine.DemoState;
  back?: () => void;
};
type Panel = "deposit" | "withdraw" | "tx" | null;
type Toast = { id: number; tone: "gain" | "loss" | "plain"; text: string };

type Store = {
  ready: boolean;
  s: engine.DemoState;
  now: number;
  lang: Lang;
  t: T;
  setLang: (l: Lang) => void;
  notify: Notify;
  setNotify: (n: Notify) => void;
  failNext: boolean;
  setFailNext: (v: boolean) => void;
  reset: (filled: boolean) => void;
  panel: Panel;
  setPanel: (p: Panel) => void;
  tx: { req: TxRequest; phase: Phase; error?: string } | null;
  request: (req: TxRequest) => void;
  sign: () => void;
  reject: () => void;
  toWallet: () => void;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

const STATE_KEY = "tradbot-demo-v1";
const PREFS_KEY = "tradbot-prefs-v1";
export const BOT_EVERY_MS = 12_000;

const read = (key: string) => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private mode or a full quota: the demo still works, it only forgets on reload. */
  }
};

export const inFlight = (p?: Phase) => p === "signed" || p === "sent" || p === "confirmed";

export function Providers({ children }: { children: ReactNode }) {
  const [s, setS] = useState<engine.DemoState>(engine.emptyState);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(0);
  const [lang, setLang] = useState<Lang>("uk");
  const [notify, setNotify] = useState<Notify>({ trades: true, transfers: true });
  const [failNext, setFailNext] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [tx, setTx] = useState<Store["tx"]>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const state = useRef(s);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const t = useCallback<T>((uk, en) => (lang === "uk" ? uk : en), [lang]);

  const commit = useCallback((next: engine.DemoState) => {
    state.current = next;
    setS(next);
    write(STATE_KEY, next);
  }, []);

  const toast = useCallback((tone: Toast["tone"], text: string) => {
    const id = Math.random();
    setToasts((all) => [...all.slice(-2), { id, tone, text }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 5000);
  }, []);

  useEffect(() => {
    const prefs = read(PREFS_KEY);
    if (prefs?.lang === "en" || prefs?.lang === "uk") setLang(prefs.lang);
    if (prefs?.notify) setNotify(prefs.notify);
    const saved = read(STATE_KEY);
    commit(saved?.version === 1 ? saved : engine.seededState(Date.now()));
    setNow(Date.now());
    setReady(true);
    const tick = setInterval(() => setNow(Date.now()), 1500);
    return () => {
      clearInterval(tick);
      timers.current.forEach(clearTimeout);
    };
  }, [commit]);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (ready) write(PREFS_KEY, { lang, notify });
  }, [lang, notify, ready]);

  useEffect(() => {
    if (!ready) return;
    const point = setInterval(() => state.current.vault && commit(engine.mark(state.current, Date.now())), 60_000);
    return () => clearInterval(point);
  }, [ready, commit]);

  useEffect(() => {
    if (!ready || !s.running) return;
    const loop = setInterval(() => {
      const next = engine.botCycle(state.current, Date.now());
      if (next === state.current) return;
      const d = next.decisions[0];
      const trade = d?.txId ? next.txs.find((x) => x.id === d.txId) : undefined;
      commit(next);
      if (trade && notify.trades) {
        const got = trade.deltas[1];
        toast(
          trade.pnl === undefined ? "plain" : trade.pnl >= 0 ? "gain" : "loss",
          trade.pnl === undefined
            ? t(`Бот купив ${tokens(lang, got.sym, got.units)}: ${reasonText(t, d.reason).toLowerCase()}`, `Bot bought ${tokens(lang, got.sym, got.units)}: ${reasonText(t, d.reason).toLowerCase()}`)
            : t(`Бот продав ${d.token}, результат ${signedUsd(lang, trade.pnl)}`, `Bot sold ${d.token}, result ${signedUsd(lang, trade.pnl)}`),
        );
      }
    }, BOT_EVERY_MS);
    return () => clearInterval(loop);
  }, [ready, s.running, commit, notify.trades, toast, t, lang]);

  const store = useMemo<Store>(() => {
    const phase = (p: Phase, error?: string) => setTx((x) => x && { ...x, phase: p, error });
    return {
      ready, s, now, lang, t, setLang, notify, setNotify, failNext, setFailNext, panel, setPanel, tx,
      reset: (filled) => {
        timers.current.forEach(clearTimeout);
        setTx(null);
        commit(filled ? engine.seededState(Date.now()) : engine.emptyState());
      },
      request: (req) => {
        if (!inFlight(tx?.phase)) setTx({ req, phase: "review" });
        setPanel("tx");
      },
      toWallet: () => phase("wallet"),
      reject: () => phase("rejected"),
      sign: () => {
        const req = tx?.req;
        if (!req || tx.phase !== "wallet") return;
        const fail = failNext;
        phase("signed");
        const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
        at(800, () => phase("sent"));
        if (fail) {
          at(2600, () => {
            setFailNext(false);
            phase("failed", t("Мережа не підтвердила транзакцію вчасно. Кошти залишилися на місці.", "The network did not confirm the transaction in time. Your funds did not move."));
          });
          return;
        }
        at(2000, () => phase("confirmed"));
        at(4200, () => {
          try {
            commit(req.apply(state.current, Date.now()));
            phase("finalized");
            if (notify.transfers) toast("plain", req.done);
          } catch {
            phase("failed", t("Транзакцію скасовано: баланс змінився, поки ви підписували. Перевірте суму та спробуйте ще раз.", "The transaction was cancelled because the balance changed while you were signing. Check the amount and try again."));
          }
        });
      },
    };
  }, [ready, s, now, lang, t, notify, failNext, panel, tx, commit, toast]);

  return (
    <Ctx.Provider value={store}>
      <MotionConfig reducedMotion="user">
        {children}
        <div className="pointer-events-none fixed inset-x-4 top-20 z-40 flex flex-col items-end gap-2" role="status">
          <AnimatePresence>
            {toasts.map((x) => (
              <motion.div
                key={x.id}
                layout
                initial={{ opacity: 0, x: 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 40 }}
                className="max-w-sm rounded-xl bg-raised px-4 py-3 text-[15px] shadow-xl shadow-bg"
              >
                <span className={`mr-2 inline-block size-2 rounded-full ${x.tone === "gain" ? "bg-gain" : x.tone === "loss" ? "bg-loss" : "bg-violet"}`} />
                {x.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </MotionConfig>
    </Ctx.Provider>
  );
}
