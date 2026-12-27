import { hash, priceAt, signals, type Signals } from "../market";
import { checkProposal, parseProposal, type Check, type Limits, type Proposal } from "../risk";
import { ALL, emptyHoldings, FREE, fromUnits, POSITION, toUnits, type Holdings, type Sym, type Tradable } from "../tokens";

/**
 * In-memory stand-in for the chain, the Anchor program and the bot. Every function is pure:
 * it takes a state and returns a new one, or throws a DemoError, as a failed transaction would.
 */
export const NETWORK_FEE = 5_000;
export const VAULT_RENT = 3_000_000;
export const POOL_FEE_BPS = 10;
/** SOL left in the wallet so that the next signature can still be paid for. */
export const WALLET_RESERVE = 10_000_000;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Strategy = "trend" | "reversion" | "careful";
export type ReasonCode =
  | "trend_up" | "trend_down" | "oversold" | "overbought" | "no_signal" | "keep" | "stop_loss" | "take_profit" | "bad_output";
export type Outcome = "executed" | "hold" | "rejected";
export type Decision = {
  id: string;
  t: number;
  token: Tradable;
  action: Proposal["action"];
  sizeUsd: number;
  confidence: number;
  reason: ReasonCode;
  rsi: number;
  raw: string;
  checks: Check[];
  outcome: Outcome;
  txId?: string;
};
export type TxKind = "deposit" | "withdraw" | "trade" | "limits" | "start" | "stop" | "close";
export type Delta = { sym: Sym; units: number };
export type Tx = {
  id: string;
  t: number;
  kind: TxKind;
  by: "owner" | "bot";
  deltas: Delta[];
  usd: number;
  /** Realised result of a sale, after pool fee and slippage. */
  pnl?: number;
  reason?: ReasonCode;
  price?: number;
};
export type EquityPoint = { t: number; value: number; net: number };
export type DemoState = {
  version: 1;
  wallet: Holdings;
  /** null until the first deposit creates the vault, and again after it is closed. */
  vault: Holdings | null;
  costs: Partial<Record<Sym, { usd: number; openedAt: number }>>;
  depositedUsd: number;
  withdrawnUsd: number;
  limits: Limits;
  strategy: Strategy;
  running: boolean;
  permissionUntil: number;
  decisions: Decision[];
  txs: Tx[];
  equity: EquityPoint[];
  counter: number;
};
export type DemoErrorCode = "no_vault" | "insufficient_vault" | "insufficient_wallet" | "bad_amount" | "nothing" | "no_position";
export class DemoError extends Error {
  constructor(public code: DemoErrorCode) {
    super(code);
  }
}

export const DEFAULT_LIMITS: Limits = {
  maxTradeUsd: 250,
  dailyLimitUsd: 600,
  maxSlippageBps: 50,
  stopLossPct: 6,
  takeProfitPct: 12,
  permissionDays: 14,
  tokens: [...POSITION],
};

export const usdOf = (sym: Sym, units: number, now: number) => fromUnits(sym, units) * priceAt(sym, now);

export function valuation(s: DemoState, now: number) {
  const sum = (syms: Sym[]) => syms.reduce((a, sym) => a + (s.vault ? usdOf(sym, s.vault[sym], now) : 0), 0);
  const free = sum(FREE);
  const positions = sum(POSITION);
  const total = free + positions;
  const net = s.depositedUsd - s.withdrawnUsd;
  return { free, positions, total, net, pnl: total - net };
}

export const positionPnl = (s: DemoState, sym: Sym, now: number) => {
  const cost = s.costs[sym]?.usd ?? 0;
  const value = s.vault ? usdOf(sym, s.vault[sym], now) : 0;
  return { cost, value, pnl: value - cost, pct: cost > 0 ? value / cost - 1 : 0 };
};

export const spentToday = (s: DemoState, now: number) => {
  const day = Math.floor(now / DAY);
  return s.txs.reduce((a, tx) => (tx.kind === "trade" && tx.by === "bot" && tx.pnl === undefined && Math.floor(tx.t / DAY) === day ? a + tx.usd : a), 0);
};

export const botStatus = (s: DemoState, now: number): "none" | "stopped" | "running" | "expired" =>
  !s.vault ? "none" : !s.running ? "stopped" : now >= s.permissionUntil ? "expired" : "running";

const nextId = (s: DemoState, prefix: string): [string, number] => {
  const n = s.counter + 1;
  const tail = Math.floor(hash(977, n) * 0xffffffff).toString(16).padStart(8, "0");
  return [`${prefix}-${n}-${tail}`, n];
};

function record(s: DemoState, tx: Omit<Tx, "id">): DemoState {
  const [id, counter] = nextId(s, "demo");
  return { ...s, counter, txs: [{ id, ...tx }, ...s.txs].slice(0, 1000) };
}

const add = (h: Holdings, deltas: Delta[]): Holdings => {
  const out = { ...h };
  for (const d of deltas) out[d.sym] += d.units;
  return out;
};

const payNetworkFee = (s: DemoState): DemoState => {
  if (s.wallet.SOL < NETWORK_FEE) throw new DemoError("insufficient_wallet");
  return { ...s, wallet: add(s.wallet, [{ sym: "SOL", units: -NETWORK_FEE }]) };
};

const assertAmount = (units: number) => {
  if (!Number.isSafeInteger(units) || units <= 0) throw new DemoError("bad_amount");
};

export const maxDeposit = (s: DemoState, sym: Sym) =>
  sym === "SOL" ? Math.max(0, s.wallet.SOL - WALLET_RESERVE - (s.vault ? 0 : VAULT_RENT)) : s.wallet[sym];

export function deposit(s0: DemoState, sym: Sym, units: number, now: number): DemoState {
  assertAmount(units);
  let s = payNetworkFee(s0);
  if (!s.vault) {
    s = { ...s, vault: emptyHoldings(), wallet: add(s.wallet, [{ sym: "SOL", units: -VAULT_RENT }]) };
  }
  if (s.wallet[sym] < units || s.wallet.SOL < 0) throw new DemoError("insufficient_wallet");
  const usd = usdOf(sym, units, now);
  s = {
    ...s,
    wallet: add(s.wallet, [{ sym, units: -units }]),
    vault: add(s.vault!, [{ sym, units }]),
    depositedUsd: s.depositedUsd + usd,
  };
  if (s.wallet.SOL < 0) throw new DemoError("insufficient_wallet");
  return mark(record(s, { t: now, kind: "deposit", by: "owner", deltas: [{ sym, units }], usd }), now);
}

/** Moves tokens from the vault to the owner's wallet. There is no other destination to pass. */
export function withdraw(s0: DemoState, items: Delta[], now: number): DemoState {
  if (!s0.vault) throw new DemoError("no_vault");
  if (items.length === 0) throw new DemoError("nothing");
  let s = payNetworkFee(s0);
  const costs = { ...s.costs };
  let usd = 0;
  for (const { sym, units } of items) {
    assertAmount(units);
    const held = s.vault![sym];
    if (held < units) throw new DemoError("insufficient_vault");
    usd += usdOf(sym, units, now);
    const cost = costs[sym];
    if (cost) {
      if (held === units) delete costs[sym];
      else costs[sym] = { ...cost, usd: cost.usd * (1 - units / held) };
    }
    s = { ...s, vault: add(s.vault!, [{ sym, units: -units }]), wallet: add(s.wallet, [{ sym, units }]) };
  }
  s = { ...s, costs, withdrawnUsd: s.withdrawnUsd + usd };
  return mark(record(s, { t: now, kind: "withdraw", by: "owner", deltas: items.map((d) => ({ sym: d.sym, units: -d.units })), usd }), now);
}

export const heldItems = (s: DemoState, syms: Sym[] = ALL): Delta[] =>
  s.vault ? syms.filter((sym) => s.vault![sym] > 0).map((sym) => ({ sym, units: s.vault![sym] })) : [];

export function withdrawAll(s0: DemoState, sellFirst: boolean, now: number): DemoState {
  let s: DemoState = { ...s0, running: false };
  if (sellFirst) for (const { sym } of heldItems(s, POSITION)) s = swap(s, sym, "USDC", s.vault![sym], now, { by: "owner" }).state;
  return withdraw(s, heldItems(s), now);
}

export function closeVault(s0: DemoState, now: number): DemoState {
  if (!s0.vault) throw new DemoError("no_vault");
  const items = heldItems(s0);
  let s: DemoState = items.length ? withdraw(s0, items, now) : payNetworkFee(s0);
  s = { ...s, vault: null, running: false, costs: {}, wallet: add(s.wallet, [{ sym: "SOL", units: VAULT_RENT }]) };
  return mark(record(s, { t: now, kind: "close", by: "owner", deltas: [], usd: 0 }), now);
}

export function setLimits(s: DemoState, limits: Limits, strategy: Strategy, now: number): DemoState {
  if (!s.vault) throw new DemoError("no_vault");
  return record({ ...payNetworkFee(s), limits, strategy }, { t: now, kind: "limits", by: "owner", deltas: [], usd: 0 });
}

export function startBot(s: DemoState, now: number): DemoState {
  if (!s.vault) throw new DemoError("no_vault");
  const permissionUntil = now + s.limits.permissionDays * DAY;
  return record({ ...payNetworkFee(s), running: true, permissionUntil }, { t: now, kind: "start", by: "owner", deltas: [], usd: 0 });
}

export function stopBot(s: DemoState, now: number): DemoState {
  if (!s.vault) throw new DemoError("no_vault");
  return record({ ...payNetworkFee(s), running: false, permissionUntil: 0 }, { t: now, kind: "stop", by: "owner", deltas: [], usd: 0 });
}

/** Swap inside the vault: what leaves in one token comes back to the same vault in the other. */
function swap(s: DemoState, from: Sym, to: Sym, units: number, now: number, meta: { by: Tx["by"]; reason?: ReasonCode; slippageBps?: number }) {
  assertAmount(units);
  if (!s.vault || s.vault[from] < units) throw new DemoError("insufficient_vault");
  const inUsd = usdOf(from, units, now);
  const keep = 1 - (POOL_FEE_BPS + (meta.slippageBps ?? 15)) / 10_000;
  const outUnits = toUnits(to, (inUsd * keep) / priceAt(to, now));
  const deltas: Delta[] = [{ sym: from, units: -units }, { sym: to, units: outUnits }];
  const selling = (POSITION as Sym[]).includes(from);
  const costs = { ...s.costs };
  let pnl: number | undefined;
  if (selling) {
    const cost = costs[from]?.usd ?? 0;
    const part = units / s.vault[from];
    pnl = inUsd * keep - cost * part;
    if (part === 1) delete costs[from];
    else costs[from] = { ...costs[from]!, usd: cost * (1 - part) };
  } else {
    costs[to] = { usd: (costs[to]?.usd ?? 0) + inUsd, openedAt: costs[to]?.openedAt ?? now };
  }
  const token = selling ? from : to;
  const state = record({ ...s, vault: add(s.vault, deltas), costs }, { t: now, kind: "trade", by: meta.by, deltas, usd: selling ? inUsd * keep : inUsd, pnl, reason: meta.reason, price: priceAt(token, now) });
  return { state, txId: state.txs[0].id };
}

export function sellPosition(s: DemoState, sym: Sym, now: number): DemoState {
  if (!s.vault || !s.vault[sym]) throw new DemoError("no_position");
  return mark(swap(payNetworkFee(s), sym, "USDC", s.vault[sym], now, { by: "owner" }).state, now);
}

type Idea = { token: Tradable; action: Proposal["action"]; reason: ReasonCode; confidence: number; share: number; automatic?: boolean; sig: Signals };

/** Rule-based stand-in for the model. The real LLM call replaces it in stage 4. */
function think(s: DemoState, now: number, roll: (k: number) => number): Idea {
  const held = POSITION.filter((sym) => s.vault![sym] > 0);
  for (const token of held) {
    const pct = positionPnl(s, token, now).pct * 100;
    const auto = pct <= -s.limits.stopLossPct ? "stop_loss" : pct >= s.limits.takeProfitPct ? "take_profit" : null;
    if (auto) return { token, action: "sell", reason: auto, confidence: 1, share: 1, automatic: true, sig: signals(token, now) };
  }
  const allowed = POSITION.filter((sym) => s.limits.tokens.includes(sym) || held.includes(sym));
  const pool = allowed.length ? allowed : POSITION;
  const token = pool[Math.floor(roll(1) * pool.length)];
  const sig = signals(token, now);
  const spread = sig.ema20 / sig.ema50 - 1;
  const has = held.includes(token);
  const hold: Idea = { token, action: "hold", reason: has && (s.strategy === "reversion" || spread > 0) ? "keep" : "no_signal", confidence: 0.35 + roll(2) * 0.2, share: 0, sig };
  const strength = Math.min(0.32, Math.abs(spread) * 8);
  const confidence = Math.min(0.93, 0.5 + strength + roll(3) * 0.12);
  if (s.strategy === "reversion") {
    if (!has && sig.rsi < 36) return { token, action: "buy", reason: "oversold", confidence: Math.min(0.9, 0.52 + (36 - sig.rsi) / 60 + roll(3) * 0.08), share: 0.2, sig };
    if (has && sig.rsi > 62) return { token, action: "sell", reason: "overbought", confidence: 0.7, share: 1, sig };
    return hold;
  }
  const gate = s.strategy === "careful" ? 0.012 : 0.004;
  if (!has && spread > gate && sig.rsi < 72) return { token, action: "buy", reason: "trend_up", confidence, share: s.strategy === "careful" ? 0.08 : 0.16, sig };
  if (has && spread < -gate / 2) return { token, action: "sell", reason: "trend_down", confidence: Math.max(confidence, 0.6), share: 1, sig };
  return hold;
}

/** One analysis cycle: model proposal, risk module, then the swap or a hold. */
export function botCycle(s: DemoState, now: number): DemoState {
  if (botStatus(s, now) !== "running") return s;
  const seed = Math.floor(now / 1000);
  const roll = (k: number) => hash(3100 + k, seed);
  const [id, counter] = nextId(s, "d");
  const idea = think(s, now, roll);
  const freeUsd = Math.max(...FREE.map((sym) => usdOf(sym, s.vault![sym], now)));
  const { total } = valuation(s, now);
  const sizeUsd = idea.action === "sell" ? usdOf(idea.token, s.vault![idea.token], now) : idea.action === "buy" ? Math.round(total * idea.share * (0.6 + roll(4) * 0.8) * 100) / 100 : 0;
  const answer: Proposal = { action: idea.action, token: idea.token, size_usd: Math.round(sizeUsd * 100) / 100, confidence: Math.round(idea.confidence * 100) / 100, reason: idea.reason };
  const broken = !idea.automatic && roll(5) < 0.03;
  const raw = broken ? `{"action": "${idea.action}", "token": "${idea.token}", "size_usd": "багато"` : JSON.stringify(answer);
  const proposal = parseProposal(raw, POSITION);
  const base: Decision = { id, t: now, token: idea.token, action: idea.action, sizeUsd: answer.size_usd, confidence: answer.confidence, reason: idea.reason, rsi: Math.round(idea.sig.rsi), raw, checks: [], outcome: "hold" };
  const push = (state: DemoState, d: Decision): DemoState => ({ ...state, counter: Math.max(state.counter, counter), decisions: [d, ...state.decisions].slice(0, 200) });

  if (!proposal) return push(s, { ...base, action: "hold", sizeUsd: 0, reason: "bad_output", checks: [{ id: "schema", ok: false }] });
  if (proposal.action === "hold") return push(s, base);

  const slippageBps = Math.round(4 + roll(6) ** 2 * 62);
  const checks = checkProposal(proposal, s.limits, {
    now,
    permissionUntil: s.permissionUntil,
    spentTodayUsd: spentToday(s, now),
    availableUsd: proposal.action === "buy" ? freeUsd : usdOf(idea.token, s.vault![idea.token], now),
    slippageBps,
    oracleDeviationBps: Math.round((roll(7) - 0.5) * 24),
    automatic: idea.automatic,
  });
  if (checks.some((c) => !c.ok)) return push(s, { ...base, checks, outcome: "rejected" });

  const pay: Sym = usdOf("USDC", s.vault!.USDC, now) >= proposal.size_usd ? "USDC" : "SOL";
  const { state, txId } =
    proposal.action === "buy"
      ? swap({ ...s, counter }, pay, idea.token, Math.min(s.vault![pay], toUnits(pay, proposal.size_usd / priceAt(pay, now))), now, { by: "bot", reason: idea.reason, slippageBps })
      : swap({ ...s, counter }, idea.token, "USDC", s.vault![idea.token], now, { by: "bot", reason: idea.reason, slippageBps });
  return mark(push(state, { ...base, checks, outcome: "executed", txId }), now);
}

/** Appends a point to the balance history. */
export function mark(s: DemoState, now: number): DemoState {
  const v = valuation(s, now);
  return { ...s, equity: [...s.equity, { t: now, value: v.total, net: v.net }].slice(-2500) };
}

export function emptyState(): DemoState {
  return {
    version: 1,
    wallet: { ...emptyHoldings(), SOL: toUnits("SOL", 14.2), USDC: toUnits("USDC", 3200) },
    vault: null,
    costs: {},
    depositedUsd: 0,
    withdrawnUsd: 0,
    limits: DEFAULT_LIMITS,
    strategy: "trend",
    running: false,
    permissionUntil: 0,
    decisions: [],
    txs: [],
    equity: [],
    counter: 0,
  };
}

/** Thirty days of history made by running the same engine over the demo market, wins and losses alike. */
export function seededState(now: number): DemoState {
  const start = Math.floor(now / HOUR) * HOUR - 30 * DAY;
  let s = deposit(emptyState(), "USDC", toUnits("USDC", 1500), start);
  s = startBot(s, start + 10 * 60_000);
  for (let h = 1; h <= 30 * 24; h++) {
    const t = start + h * HOUR;
    if (h === 9 * 24 + 5) s = deposit(s, "SOL", toUnits("SOL", 3), t);
    if (h === 13 * 24 + 8) s = startBot(s, t);
    if (h === 21 * 24 + 3) s = withdraw(s, [{ sym: "USDC", units: Math.min(s.vault!.USDC, toUnits("USDC", 200)) }], t);
    if (h === 26 * 24 + 2) s = startBot(s, t);
    s = h % 2 === 0 ? botCycle(s, t) : s;
    s = mark(s, t);
  }
  return mark(s, now);
}
