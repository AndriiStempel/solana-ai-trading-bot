"""24/7 paper execution loop — plain Python, no model in the loop.

Acts only on closed candles. Every signal passes the risk wall. Fills are on paper, with a
unique order id (strategy|market|decision-candle) so a retry never duplicates. Spread and
slippage are logged as honest estimates. A strategy pauses if its rolling 20-trade paper
average drops below half its backtest average or below zero. State is saved atomically and
restored on restart. STOP.flag halts everything instantly.

Paper only. There is no path here to a real wallet or mainnet. Real orders would be added
only after the owner types "go live", and the risk wall stays in front of them either way.

Run (needs an always-on server — see README):  cd desk && python3 -m engine.paper_engine
"""
from __future__ import annotations

import csv
import importlib
import json
import os
import time
from collections import deque
from datetime import datetime, timezone

from common import DESK, Candle, atr, load_candles
from risk.risk_wall import Account, Order, RiskConfig, check_order, size, STOP_FLAG, CLUSTER

STATE = os.path.join(DESK, "reports", "engine_state.json")
TRADES = os.path.join(DESK, "reports", "paper_trades.csv")
WINNERS = os.path.join(DESK, "reports", "winners.csv")
SLIP = 0.001  # estimated slippage a side, same assumption as the backtest
FEE = 0.001


class Engine:
    def __init__(self, cfg: RiskConfig = RiskConfig(), start_balance: float = 10_000.0):
        self.cfg = cfg
        self.state = {
            "balance": start_balance, "equity": start_balance, "peak_equity": start_balance,
            "day": "", "day_pnl": 0.0, "positions": {}, "filled": [], "paused": [],
            "recent": {}, "backtest_avg": {},
        }
        self._recent: dict[str, deque] = {}

    # ---- persistence -------------------------------------------------------
    def save(self) -> None:
        os.makedirs(os.path.dirname(STATE), exist_ok=True)
        self.state["recent"] = {k: list(v) for k, v in self._recent.items()}
        tmp = STATE + ".tmp"
        with open(tmp, "w") as f:
            json.dump(self.state, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, STATE)  # atomic: a crash mid-write never corrupts the live file

    def load(self) -> None:
        if os.path.exists(STATE):
            with open(STATE) as f:
                self.state = json.load(f)
            self._recent = {k: deque(v, maxlen=20) for k, v in self.state.get("recent", {}).items()}

    def load_backtest_avgs(self) -> None:
        if not os.path.exists(WINNERS):
            return
        with open(WINNERS, newline="") as f:
            for row in csv.DictReader(f):
                trades = int(row["trades"]) or 1
                key = f"{row['strategy']}|{row['market']}"
                self.state["backtest_avg"][key] = float(row["holdout_return"]) / trades

    # ---- helpers -----------------------------------------------------------
    def _account(self) -> Account:
        s = self.state
        return Account(s["balance"], s["equity"], s["peak_equity"], s["day_pnl"],
                       [dict(market=p["market"], risk_usd=p["risk_usd"], cluster=CLUSTER.get(p["market"], p["market"]))
                        for p in s["positions"].values()])

    def _roll_day(self, candle_t: int) -> None:
        day = datetime.fromtimestamp(candle_t / 1000, timezone.utc).date().isoformat()
        if day != self.state["day"]:
            self.state["day"] = day
            self.state["day_pnl"] = 0.0

    def _is_paused(self, key: str) -> bool:
        if key in self.state["paused"]:
            return True
        r = self._recent.get(key)
        base = self.state["backtest_avg"].get(key, 0.0)
        if r is not None and len(r) >= 20:
            avg = sum(r) / len(r)
            if avg < max(0.0, 0.5 * base):
                self.state["paused"].append(key)
                return True
        return False

    def _log_fill(self, oid, market, strat, side, price, units, candle_t) -> None:
        os.makedirs(os.path.dirname(TRADES), exist_ok=True)
        new = not os.path.exists(TRADES)
        with open(TRADES, "a", newline="") as f:
            w = csv.writer(f)
            if new:
                w.writerow(["utc", "order_id", "market", "strategy", "side", "price", "units", "spread_est", "slippage_est"])
            w.writerow([datetime.fromtimestamp(candle_t / 1000, timezone.utc).isoformat(timespec="seconds"),
                        oid, market, strat, side, f"{price:.6f}", f"{units:.6f}", f"{price*0.0005:.6f}", f"{price*SLIP:.6f}"])

    # ---- the loop body -----------------------------------------------------
    def on_closed_candle(self, strat, market: str, history: list[Candle]) -> str:
        """Process one newly closed candle for one strategy/market. `history` ends with the
        new candle and holds enough prior candles to warm the indicators. Returns a word:
        halted / exit / fill / skip."""
        if os.path.exists(STOP_FLAG):
            return "halted"
        if len(history) < 3:
            return "skip"
        key = f"{strat.id}|{market}"
        c = history[-1]
        self._roll_day(c.t)
        a = atr(history, strat.atr_period)

        # 1) manage an open position against the new candle
        pos = self.state["positions"].get(key)
        result = "skip"
        if pos is not None:
            exits = strat.exits(history, strat.knobs)
            exit_px = None
            if c.l <= pos["stop"]:
                exit_px = min(c.o, pos["stop"])
            elif exits[-2]:                      # decided at the prior close
                exit_px = c.o
            elif (c.t - pos["opened_t"]) / 3_600_000 >= int(strat.knobs.get("time_stop", 72)):
                exit_px = c.o
            if exit_px is not None:
                fill = exit_px * (1 - SLIP)
                pnl = pos["units"] * fill * (1 - FEE) - pos["cost"]
                self.state["balance"] += pnl
                self.state["equity"] = self.state["balance"]
                self.state["day_pnl"] += pnl
                self.state["peak_equity"] = max(self.state["peak_equity"], self.state["equity"])
                self._recent.setdefault(key, deque(maxlen=20)).append(pnl / pos["cost"] if pos["cost"] else 0.0)
                del self.state["positions"][key]
                result = "exit"

        # 2) consider a new entry: decided at history[-2] close, filled at this candle's open
        if key not in self.state["positions"] and not self._is_paused(key):
            entries = strat.entries(history, strat.knobs)
            if entries[-2] and a[-2]:
                oid = f"{strat.id}|{market}|{history[-2].t}"
                if oid in self.state["filled"]:
                    return result                 # retry-safe: never fill the same decision twice
                fill = c.o * (1 + SLIP)
                stop = fill - strat.stop_mult * a[-2]
                order = Order(market=market, side="buy", entry=fill, stop=stop, atr=a[-2])
                ok, reason = check_order(order, self._account(), self.cfg)
                if ok:
                    units = size(order, self._account(), self.cfg)
                    cost = units * fill * (1 + FEE)
                    self.state["positions"][key] = {
                        "market": market, "units": units, "entry": fill, "stop": stop,
                        "cost": cost, "opened_t": c.t, "risk_usd": units * (fill - stop)}
                    self.state["filled"].append(oid)
                    self._log_fill(oid, market, strat.id, "buy", fill, units, c.t)
                    result = "fill"
        return result

    # ---- always-on runner (needs a server) --------------------------------
    def run_forever(self, interval_s: int = 3600):
        self.load()
        self.load_backtest_avgs()
        winners = _winner_specs()
        print(f"paper engine up with {len(winners)} winner(s). Paper only. Ctrl-C to stop.")
        last_seen: dict[str, int] = {}
        while True:
            if os.path.exists(STOP_FLAG):
                print("STOP.flag present — halted. Remove it to resume.")
                time.sleep(interval_s)
                continue
            for strat, market in winners:
                path = os.path.join(DESK, "data", f"{market}_1h.csv")
                if not os.path.exists(path):
                    continue
                history = load_candles(path)
                if not history or history[-1].t == last_seen.get(market):
                    continue
                last_seen[market] = history[-1].t
                self.on_closed_candle(strat, market, history)
            self.save()
            time.sleep(interval_s)


def _winner_specs():
    out = []
    if not os.path.exists(WINNERS):
        return out
    with open(WINNERS, newline="") as f:
        for row in csv.DictReader(f):
            mod = importlib.import_module(f"strategies.{row['strategy']}")
            strat = mod.STRATEGY
            try:
                strat.knobs = eval(row["knobs"], {"__builtins__": {}})  # a dict of numbers written by our own backtest
            except Exception:
                pass
            out.append((strat, row["market"]))
    return out


if __name__ == "__main__":
    Engine().run_forever()
