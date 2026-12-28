import type { Proposal } from "./engine";
import { reasons, type Features } from "./signals";
import type { Pair } from "./types";

export type Candidate = { pair: Pair; f: Features; spreadPct: number; held: boolean };
export const CANDIDATES = 8;

/** Code narrows 200 pairs to a handful before any model is asked. */
export function shortlist(all: Candidate[]): Candidate[] {
  const held = all.filter((c) => c.held);
  const fresh = all.filter((c) => !c.held && !c.pair.block && c.f.score >= 62).sort((a, b) => b.f.score - a.f.score);
  return [...held, ...fresh].slice(0, CANDIDATES);
}

export const stopDistance = (f: Features) => Math.min(0.08, Math.max(0.015, f.atr * 5));

/** Rule-based proposals. They trade when no Claude key is set, and in the backtest. */
export function ruleProposals(list: Candidate[], equity: number, maxTradeUsd: number): Proposal[] {
  return list.map(({ pair, f, held }) => {
    const risk = stopDistance(f);
    const buy = !held && f.score >= 72 && f.rsi < 76;
    return {
      mint: pair.mint,
      action: buy ? "buy" : "hold",
      entry: pair.price,
      stop: pair.price * (1 - risk),
      take: pair.price * (1 + 2 * risk),
      /* Each trade risks half a percent of the account at its stop. */
      sizeUsd: Math.floor(Math.min(maxTradeUsd, (equity * 0.005) / risk)),
      confidence: Math.min(0.95, f.score / 100),
      codes: reasons(f),
    };
  });
}

/** Reads a model answer. Any malformed item becomes a hold; an unknown pair is dropped. */
export function parseAnswer(value: unknown, list: Candidate[]): Proposal[] {
  const items = (value as { decisions?: unknown })?.decisions;
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  return items.flatMap((raw): Proposal[] => {
    const v = raw as Record<string, unknown>;
    const c = list[Number(/^P([1-9]\d?)$/.exec(String(v?.id))?.[1]) - 1];
    if (!c || seen.has(c.pair.mint)) return [];
    seen.add(c.pair.mint);
    const num = (k: string) => (typeof v[k] === "number" && Number.isFinite(v[k]) && (v[k] as number) >= 0 ? (v[k] as number) : NaN);
    const text = (k: string) => (typeof v[k] === "string" ? (v[k] as string).slice(0, 400) : "");
    const p: Proposal = {
      mint: c.pair.mint, action: v.action === "buy" || v.action === "sell" ? v.action : "hold", entry: c.pair.price, stop: num("stop_loss"), take: num("take_profit"),
      sizeUsd: num("size_usd"), confidence: num("confidence"), codes: reasons(c.f), why: text("why"), invalidation: text("invalidation"),
    };
    const sane = [p.stop, p.take, p.sizeUsd, p.confidence].every(Number.isFinite) && p.confidence <= 1;
    return [p.action === "buy" && !sane ? { ...p, action: "hold", stop: 0, take: 0, sizeUsd: 0, confidence: 0 } : { ...p, stop: p.stop || 0, take: p.take || 0, sizeUsd: p.sizeUsd || 0, confidence: p.confidence || 0 }];
  });
}

const sig = (n: number) => Number(n.toPrecision(5));

/** Pairs go to the model as P1..P8 with numbers only. Token names are written by strangers and never reach the prompt. */
export function buildPrompt(list: Candidate[], account: { equity: number; cash: number; maxTradeUsd: number }, language: "uk" | "en"): { system: string; user: string } {
  return {
    system: `You review spot trade candidates on Solana for a paper-trading account. Long only, no leverage, bought with USDC. Code has already screened 200 pairs and computed the figures; it also enforces stops and limits after you answer.

For each candidate choose buy, sell (only if held is true) or hold. Hold is the right answer whenever the edge is unclear after costs. Judge from the figures given and do not claim knowledge of news or the token's identity.

Figures: trend, momentum, breakout and vwap_gap are in units of the 15-minute ATR. volume is the last hour against the usual hour. cost_pct is the one-way cost of a $1000 trade. score is the screener's 0-100 summary.

For a buy set stop_loss below price by 1 to 12 percent, take_profit at least 1.2 times that distance above, size_usd within max_trade_usd, and confidence from 0 to 1. For hold and sell use 0 for the numbers you do not need.
why: one or two short sentences in ${language === "uk" ? "Ukrainian" : "English"} naming the figures that decided it. invalidation: one short sentence on what would cancel the idea.`,
    user: JSON.stringify({
      account: { equity_usd: Math.round(account.equity), cash_usd: Math.round(account.cash), max_trade_usd: account.maxTradeUsd },
      candidates: list.map((c, i) => ({
        id: `P${i + 1}`, held: c.held, price: sig(c.pair.price), score: c.f.score, trend: sig(c.f.trend), momentum: sig(c.f.momentum), breakout: sig(c.f.breakout), vwap_gap: sig(c.f.vwapGap), rsi: Math.round(c.f.rsi),
        atr_pct: sig(c.f.atr * 100), volume: sig(c.f.volume), high_6h: sig(c.f.high), low_6h: sig(c.f.low), change_24h_pct: sig(c.pair.ch24h * 100), buy_share_1h: sig(c.pair.buy1h), liquidity_usd: c.pair.liq, cost_pct: sig(c.spreadPct),
      })),
    }),
  };
}

export const ANSWER_SHAPE = `{"decisions":[{"id":"P1","action":"buy|sell|hold","stop_loss":0,"take_profit":0,"size_usd":0,"confidence":0,"why":"","invalidation":""}]}`;
