import type { Sym } from "./tokens";

/** What the model is allowed to answer with. Anything else is treated as "hold". */
export type Proposal = {
  action: "buy" | "sell" | "hold";
  token: Sym;
  size_usd: number;
  confidence: number;
  reason: string;
};

export type Limits = {
  maxTradeUsd: number;
  dailyLimitUsd: number;
  maxSlippageBps: number;
  stopLossPct: number;
  takeProfitPct: number;
  permissionDays: number;
  tokens: Sym[];
};

export const LIMIT_RANGE = {
  maxTradeUsd: [5, 5_000],
  dailyLimitUsd: [5, 20_000],
  maxSlippageBps: [10, 300],
  stopLossPct: [1, 50],
  takeProfitPct: [1, 200],
  permissionDays: [1, 30],
} as const;

export const MIN_CONFIDENCE = 0.55;
export const MIN_TRADE_USD = 1;

export type CheckId = "schema" | "confidence" | "token" | "size" | "daily" | "slippage" | "oracle" | "expiry" | "balance";
export type Check = { id: CheckId; ok: boolean; actual?: number; limit?: number };

export type RiskContext = {
  now: number;
  permissionUntil: number;
  spentTodayUsd: number;
  /** USD the vault can spend on this buy, or the USD value of the token it can sell. */
  availableUsd: number;
  slippageBps: number;
  /** Quoted price's distance from the Pyth price. */
  oracleDeviationBps: number;
  /** Stop-loss and take-profit come from code, not from the model, so confidence does not apply. */
  automatic?: boolean;
};

/** Validates raw model output. Returns null on anything malformed. */
export function parseProposal(raw: string, known: readonly string[]): Proposal | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null) return null;
  const p = v as Record<string, unknown>;
  const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  if (p.action !== "buy" && p.action !== "sell" && p.action !== "hold") return null;
  if (typeof p.token !== "string" || !known.includes(p.token)) return null;
  if (!finite(p.size_usd) || p.size_usd < 0 || (p.action !== "hold" && p.size_usd === 0)) return null;
  if (!finite(p.confidence) || p.confidence < 0 || p.confidence > 1) return null;
  if (typeof p.reason !== "string" || p.reason.length > 500) return null;
  return { action: p.action, token: p.token as Sym, size_usd: p.size_usd, confidence: p.confidence, reason: p.reason };
}

/**
 * Plain-code gate between the model and the chain. The contract repeats every check except
 * schema and confidence. Selling back to USDC is not blocked by the size and daily limits:
 * otherwise a used-up limit could keep a stop-loss from firing.
 */
export function checkProposal(p: Proposal, limits: Limits, ctx: RiskContext): Check[] {
  const buy = p.action === "buy";
  const checks: Check[] = [{ id: "schema", ok: true }];
  if (!ctx.automatic) checks.push({ id: "confidence", ok: p.confidence >= MIN_CONFIDENCE, actual: p.confidence, limit: MIN_CONFIDENCE });
  checks.push({ id: "expiry", ok: ctx.now < ctx.permissionUntil });
  checks.push({ id: "token", ok: limits.tokens.includes(p.token) || !buy });
  if (buy) {
    checks.push({ id: "size", ok: p.size_usd <= limits.maxTradeUsd && p.size_usd >= MIN_TRADE_USD, actual: p.size_usd, limit: limits.maxTradeUsd });
    const total = ctx.spentTodayUsd + p.size_usd;
    checks.push({ id: "daily", ok: total <= limits.dailyLimitUsd, actual: total, limit: limits.dailyLimitUsd });
  }
  checks.push({ id: "balance", ok: p.size_usd <= ctx.availableUsd + 0.01, actual: p.size_usd, limit: ctx.availableUsd });
  checks.push({ id: "slippage", ok: ctx.slippageBps <= limits.maxSlippageBps, actual: ctx.slippageBps, limit: limits.maxSlippageBps });
  checks.push({ id: "oracle", ok: Math.abs(ctx.oracleDeviationBps) <= limits.maxSlippageBps, actual: Math.abs(ctx.oracleDeviationBps), limit: limits.maxSlippageBps });
  return checks;
}

/** Whether a limits form is inside the ranges the contract will accept. */
export function validLimits(l: Limits): boolean {
  return (
    (Object.keys(LIMIT_RANGE) as (keyof typeof LIMIT_RANGE)[]).every((k) => {
      const [min, max] = LIMIT_RANGE[k];
      return Number.isFinite(l[k]) && l[k] >= min && l[k] <= max;
    }) &&
    l.maxTradeUsd <= l.dailyLimitUsd &&
    l.tokens.length > 0
  );
}
