import type { Limits, Proposal, RiskCode } from "./engine";
import { ema, rsi } from "./indicators";
import { REBOUND, RULES, type Rules } from "./rules";
import { SCAN, signals } from "./scan";
import { cheapInRange, fell, reasons, rose, type Features } from "./signals";
import type { Candle, Pair } from "./types";

export type Candidate = { pair: Pair; f: Features; spreadPct: number; held: boolean };
export const CANDIDATES = 8;
/** Score from which the rules buy, and the same in the bold style. */
export const ENTRY_SCORE = 72;
export const BOLD_SCORE = 62;
export const buyScore = ({ style }: Pick<Limits, "style">) => (style === "scan" ? SCAN.score : style === "bold" ? BOLD_SCORE : ENTRY_SCORE);
/** The figures call for a purchase in this style. */
export const calls = (f: Features, l: Pick<Limits, "style">) => (l.style === "scan" ? signals(f) : l.style === "rebound" ? fell(f) : f.score >= buyScore(l));

/** Code narrows 200 pairs to a handful before any model is asked. */
export function shortlist(all: Candidate[], { sideways, maxPositions, style }: Pick<Limits, "sideways" | "maxPositions" | "style">, rules: Rules = RULES): Candidate[] {
  const held = all.filter((c) => c.held);
  if (style === "rebound") {
    /* A cost may still be a rough estimate here, so a pair that looks costly goes last instead of out. It is bought only once a quote says it is cheap. */
    const costly = (c: Candidate) => Number(c.spreadPct > REBOUND.maxCostPct);
    /* The mirror short rule (rules.shorts) also looks at pairs that rose as sharply. For longs only this
     * sort is identical to the original (every drop is negative, so |b|-|a| equals a-b). */
    const signalled = (c: Candidate) => fell(c.f) || (!!rules.shorts && rose(c.f));
    return [...held, ...all.filter((c) => !c.held && !c.pair.block && signalled(c)).sort((a, b) => costly(a) - costly(b) || Math.abs(b.f.drop!) - Math.abs(a.f.drop!)).slice(0, CANDIDATES)];
  }
  if (style === "scan") return [...held, ...all.filter((c) => !c.held && !c.pair.block && signals(c.f)).sort((a, b) => b.f.score - a.f.score).slice(0, CANDIDATES)];
  /* A cheap sideways pair has a low trend score by nature, so it is ranked by how far it fell. */
  const rank = (c: Candidate) => (sideways && rules.regime && cheapInRange(c.f) ? 60 - 10 * c.f.deviation : c.f.score);
  const fresh = all.filter((c) => !c.held && !c.pair.block && rank(c) >= 62).sort((a, b) => rank(b) - rank(a));
  /* Open positions are looked at again too, so the list grows with their limit or they would crowd out new pairs. */
  return [...held, ...fresh.slice(0, CANDIDATES)].slice(0, Math.max(CANDIDATES, maxPositions + 2));
}

export const stopDistance = (f: Features) => Math.min(0.08, Math.max(0.015, f.atr * 5));

/** What speaks against buying, from the figures alone. Never empty: some risk is always there. */
export function objections(c: Candidate): RiskCode[] {
  const { f, pair } = c;
  const out: RiskCode[] = [];
  if (f.regime === "down") out.push("falling");
  if (f.rsi > 68) out.push("late");
  if (f.volume < 1) out.push("quiet");
  if (f.breakout < 0 && f.breakout > -1.5) out.push("ceiling");
  if (c.spreadPct > 0.3) out.push("costly");
  if (pair.liq < 300_000) out.push("shallow");
  if (pair.ch24h > 0.25) out.push("overrun");
  if (pair.kind === "meme") out.push("herd");
  return out.length ? out.slice(0, 3) : ["ordinary"];
}

/** Rule-based proposals. They trade when no Claude key is set, and in the backtest. */
export function ruleProposals(list: Candidate[], equity: number, { maxTradeUsd, sideways, style, takePct, stopPct }: Pick<Limits, "maxTradeUsd" | "sideways" | "style" | "takePct" | "stopPct">, rules: Rules = RULES): Proposal[] {
  return list.map((c) => {
    const { pair, f, held } = c;
    if (style === "scan") {
      return {
        mint: pair.mint, action: !held && signals(f) ? "buy" : "hold", strategy: "scan", entry: pair.price, stop: pair.price * (1 - stopPct / 100), take: pair.price * (1 + takePct / 100),
        /* The engine sets the size from the share of the account chosen in the settings. */
        sizeUsd: maxTradeUsd, confidence: Math.min(0.95, f.score / 100), codes: reasons(f), against: objections(c),
      };
    }
    if (style === "rebound") {
      /* Mirror short: a rise as sharp as the fall the rebound buys. Same hold, stop and target, read upside-down. */
      if (rules.shorts && !held && rose(f) && f.hour && c.spreadPct <= REBOUND.maxCostPct) {
        return {
          mint: pair.mint, action: "short", side: "short", strategy: "rebound", entry: pair.price, stop: pair.price * (1 + REBOUND.stop), take: pair.price * (1 - REBOUND.take),
          sizeUsd: maxTradeUsd, confidence: 0.6, codes: reasons(f), against: objections(c),
        };
      }
      return {
        mint: pair.mint, action: !held && fell(f) && f.hour && c.spreadPct <= REBOUND.maxCostPct ? "buy" : "hold", side: "long", strategy: "rebound", entry: pair.price, stop: pair.price * (1 - REBOUND.stop), take: pair.price * (1 + REBOUND.take),
        sizeUsd: maxTradeUsd, confidence: 0.6, codes: reasons(f), against: objections(c),
      };
    }
    if (sideways && rules.regime && cheapInRange(f)) {
      const gain = f.mean / pair.price - 1;
      return {
        mint: pair.mint, action: held || gain <= 0 ? "hold" : "buy", strategy: "range", entry: pair.price, stop: pair.price * (1 - gain / 1.3), take: f.mean,
        sizeUsd: maxTradeUsd, confidence: 0.6, codes: reasons(f), against: objections(c),
      };
    }
    const risk = stopDistance(f);
    const buy = !held && f.score >= buyScore({ style }) && f.rsi < 76;
    return {
      mint: pair.mint,
      action: buy ? "buy" : "hold",
      strategy: "trend",
      entry: pair.price,
      stop: pair.price * (1 - risk),
      take: pair.price * (1 + 2 * risk),
      /* The engine cuts this down to the allowed loss. The first version sized here, at half a percent. */
      sizeUsd: rules.sizing ? maxTradeUsd : Math.floor(Math.min(maxTradeUsd, (equity * 0.005) / risk)),
      confidence: Math.min(0.95, f.score / 100),
      codes: reasons(f),
      against: objections(c),
    };
  });
}

/** Reads a model answer. Any malformed item becomes a hold; an unknown pair is dropped. The size is not the model's to choose. */
export function parseAnswer(value: unknown, list: Candidate[], maxTradeUsd: number): Proposal[] {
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
      strategy: c.f.regime === "range" ? "range" : "trend", sizeUsd: maxTradeUsd, confidence: num("confidence"), codes: reasons(c.f), against: objections(c), why: text("why"), whyNot: text("why_not"), invalidation: text("invalidation"),
    };
    const sane = [p.stop, p.take, p.confidence].every(Number.isFinite) && p.confidence <= 1 && !!p.whyNot?.trim();
    return [p.action === "buy" && !sane ? { ...p, action: "hold", stop: 0, take: 0, sizeUsd: 0, confidence: 0 } : { ...p, stop: p.stop || 0, take: p.take || 0, confidence: p.confidence || 0 }];
  });
}

const sig = (n: number) => Number(n.toPrecision(5));

/** Pairs go to the model as P1..P8 with numbers only. Token names are written by strangers and never reach the prompt. */
export function buildPrompt(list: Candidate[], account: { equity: number; cash: number; marketRegime: string; sideways: boolean }, language: "en" | "ru" | "uk"): { system: string; user: string } {
  return {
    system: `You review spot trade candidates on Solana for a paper-trading account. Long only, no leverage, bought with USDC. Code has already screened 200 pairs and computed the figures; it also sets the trade size from the allowed loss and enforces stops and limits after you answer.

For each candidate choose buy, sell (only if held is true) or hold. Hold is the right answer whenever the edge is unclear after costs. Before each buy, argue the other side: name the likeliest way the trade loses. If that argument is as strong as the case for buying, hold. Judge from the figures given and do not claim knowledge of news or the token's identity.

Figures: trend, momentum, breakout and vwap_gap are in units of the 15-minute ATR. volume is the last hour against the usual hour. cost_pct is the one-way cost of a $1000 trade. score is the screener's 0-100 trend summary. regime is the last 8 hours: up, down or range. deviation is the distance from the 5-hour average in standard deviations. market_regime is the same reading for SOL, which most pairs follow.

In an up regime look for continuation. ${account.sideways ? "In a range look for a drop to the lower edge with the average as the target." : "Do not buy in a range: that strategy is switched off."} Do not buy in a down regime.

For a buy set stop_loss below price by 1 to 12 percent, take_profit at least 1.2 times that distance above, at a distance of at least 4 times the round trip cost (twice cost_pct), and confidence from 0 to 1. For hold and sell use 0 for the numbers you do not need.
why: one or two short sentences in ${{ uk: "Ukrainian", ru: "Russian", en: "English" }[language]} naming the figures that decided it. why_not: one short sentence, same language, with the strongest reason the trade could fail; required for a buy. invalidation: one short sentence on what would cancel the idea.`,
    user: JSON.stringify({
      account: { equity_usd: Math.round(account.equity), cash_usd: Math.round(account.cash), market_regime: account.marketRegime },
      candidates: list.map((c, i) => ({
        id: `P${i + 1}`, held: c.held, price: sig(c.pair.price), score: c.f.score, trend: sig(c.f.trend), momentum: sig(c.f.momentum), breakout: sig(c.f.breakout), vwap_gap: sig(c.f.vwapGap), regime: c.f.regime, deviation: sig(c.f.deviation), average: sig(c.f.mean), rsi: Math.round(c.f.rsi),
        atr_pct: sig(c.f.atr * 100), volume: sig(c.f.volume), high_6h: sig(c.f.high), low_6h: sig(c.f.low), change_24h_pct: sig(c.pair.ch24h * 100), buy_share_1h: sig(c.pair.buy1h), liquidity_usd: c.pair.liq, cost_pct: sig(c.spreadPct),
      })),
    }),
  };
}

export const ANSWER_SHAPE = `{"decisions":[{"id":"P1","action":"buy|sell|hold","stop_loss":0,"take_profit":0,"confidence":0,"why":"","why_not":"","invalidation":""}]}`;

export type Reading = { t: number; ema9: number | null; ema21: number | null; rsi: number | null; /** Volume against the average of the 20 candles before. */ volume: number | null; signal: "buy" | "sell" | null };

/**
 * EMA 9 crossing with RSI and volume, checks/crossing-plan.md. One reading per closed candle.
 * A reading uses that candle and older ones only, so later prices never change it.
 */
export function analyzeMarket(candles: Candle[]): Reading[] {
  const close = candles.map((c) => c.c);
  const [fast, slow, strength] = [ema(close, 9), ema(close, 21), rsi(close, 14)];
  return candles.map((c, i) => {
    const before = i >= 20 ? candles.slice(i - 20, i).reduce((a, x) => a + x.v, 0) / 20 : 0;
    const volume = before > 0 ? c.v / before : null;
    const [e, last, r] = [fast[i], i ? fast[i - 1] : null, strength[i]];
    let signal: Reading["signal"] = null;
    if (e !== null && last !== null && r !== null) {
      if (c.c < e || r > 75) signal = "sell";
      else if (close[i - 1] <= last && c.c > e && r < 70 && volume !== null && volume > 1) signal = "buy";
    }
    return { t: c.t, ema9: e, ema21: slow[i], rsi: r, volume, signal };
  });
}
