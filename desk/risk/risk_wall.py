"""Risk wall — plain Python, no model inside. Every order hits this first.

It sizes the trade from a 2xATR stop, checks the owner's hard limits from CLAUDE.md, and
blocks anything unsafe. Its block beats every agent. Only the owner changes a limit (locked
by ../.claude/settings.json) or removes STOP.flag. Every block is logged to reports/risk.log.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from datetime import datetime, timezone

DESK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STOP_FLAG = os.path.join(DESK, "STOP.flag")
RISK_LOG = os.path.join(DESK, "reports", "risk.log")

# Correlated clusters: the crypto majors move together, so they share one cluster cap.
CLUSTER = {"BTCUSDT": "crypto", "ETHUSDT": "crypto", "SOLUSDT": "crypto"}


@dataclass(frozen=True)
class RiskConfig:
    risk_per_trade: float = 0.005      # 0.5% of balance
    max_positions: int = 3
    daily_loss_stop: float = -0.02     # -2% of balance halts new trades that day
    max_drawdown: float = 0.10         # -10% from peak halts the bot
    cluster_cap: float = 0.01          # 1% of balance at risk per correlated cluster
    stop_mult: float = 2.0


@dataclass
class Account:
    balance: float
    equity: float
    peak_equity: float
    day_pnl: float = 0.0               # realised P/L so far this UTC day
    positions: list = field(default_factory=list)  # each: {"market","risk_usd","cluster"}


@dataclass
class Order:
    market: str
    side: str          # "buy" only for now (long, spot)
    entry: float
    stop: float | None
    atr: float | None


def size(order: Order, account: Account, cfg: RiskConfig = RiskConfig()) -> float:
    """Units to trade: dollar risk / stop distance (2xATR). 0 if it cannot be sized."""
    if order.atr is None or order.atr <= 0 or order.entry <= 0:
        return 0.0
    stop = order.stop if order.stop is not None else order.entry - cfg.stop_mult * order.atr
    dist = order.entry - stop
    if dist <= 0:
        return 0.0
    units = (cfg.risk_per_trade * account.balance) / dist
    notional = units * order.entry
    if notional > account.equity:       # no leverage
        units = account.equity / order.entry
    return units


def _log(reason: str, order: Order) -> None:
    os.makedirs(os.path.dirname(RISK_LOG), exist_ok=True)
    with open(RISK_LOG, "a") as f:
        f.write(f"{datetime.now(timezone.utc).isoformat(timespec='seconds')} BLOCK {order.market} {order.side}: {reason}\n")


def check_order(order: Order, account: Account, cfg: RiskConfig = RiskConfig(), *, log: bool = True):
    """Return (ok, reason). ok=False means the order is blocked and must not be placed."""
    def block(reason: str):
        if log:
            _log(reason, order)
        return False, reason

    if os.path.exists(STOP_FLAG):
        return block("STOP.flag present — bot halted")
    if order.side != "buy":
        return block("only long spot orders are allowed")
    if order.entry is None or order.entry <= 0 or order.atr is None or order.atr <= 0:
        return block("missing or bad market data")
    if order.stop is None:
        return block("no stop attached")
    if order.stop >= order.entry:
        return block("stop is not below entry")
    if account.peak_equity > 0 and (1 - account.equity / account.peak_equity) >= cfg.max_drawdown:
        return block(f"max drawdown {cfg.max_drawdown:.0%} reached — halted")
    if account.day_pnl <= cfg.daily_loss_stop * account.balance:
        return block(f"daily loss stop {cfg.daily_loss_stop:.0%} — no new trades today")
    if len(account.positions) >= cfg.max_positions:
        return block(f"max {cfg.max_positions} open positions")

    units = size(order, account, cfg)
    if units <= 0:
        return block("order could not be sized")
    risk_usd = units * (order.entry - order.stop)
    cluster = CLUSTER.get(order.market, order.market)
    cluster_risk = sum(p["risk_usd"] for p in account.positions if p["cluster"] == cluster) + risk_usd
    if cluster_risk > cfg.cluster_cap * account.balance + 1e-9:
        return block(f"correlated cluster '{cluster}' over {cfg.cluster_cap:.0%} risk cap")
    return True, "ok"
