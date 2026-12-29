"""Backtest gates — plain Python, no model inside.

Rolling walk-forward tune on the first 65% of history, freeze, then test once on the
untouched last 35%. Real fees, 2x slippage and next-bar fills. Each knob is shifted
-20/0/+20% and every neighbour must stay profitable in-sample. A survivor must beat
buy-and-hold and a dumb 50-bar breakout on the held-out data. Every attempt is logged to
reports/trials.csv; winners to reports/winners.csv, failures to ideas/graveyard.md.

Run:  cd desk && python3 -m backtest.backtest
"""
from __future__ import annotations

import csv
import importlib
import os
from datetime import datetime, timezone

from common import DESK, Candle, atr, load_candles, max_drawdown, sharpe, total_return

FEE = 0.001          # 0.1% a side
SLIP = 0.001         # ~0.05% base slippage, already doubled (2x) per the rules, a side
RISK_PER_TRADE = 0.005
HOLDOUT = 0.35
MIN_TRADES = 5
STRATEGIES = ["trend_ema", "mean_revert_rsi", "breakout_range"]
MARKETS = ["SOLUSDT", "BTCUSDT", "ETHUSDT"]


def simulate(candles, entries, exits, knobs, *, from_index=0, stop_mult=2.0, atr_period=14):
    """Walk the bars. Decide at a bar's close, fill at the next bar's open with costs.
    Returns metrics, the trade list and the equity curve. Long only, no leverage."""
    a = atr(candles, atr_period)
    equity = 1.0
    curve = [equity]
    rets: list[float] = []
    trades = []
    pos = None  # dict: entry, stop, units, opened_i, time_stop
    time_stop = int(knobs.get("time_stop", 72))
    for i in range(1, len(candles)):
        k = candles[i]
        if pos is not None:
            exit_px = None
            reason = ""
            if k.l <= pos["stop"]:
                exit_px, reason = min(k.o, pos["stop"]), "stop"
            elif exits[i - 1]:
                exit_px, reason = k.o, "signal"
            elif i - pos["opened_i"] >= time_stop:
                exit_px, reason = k.o, "time"
            if exit_px is not None:
                fill = exit_px * (1 - SLIP)
                gross = pos["units"] * fill * (1 - FEE)
                pnl = gross - pos["cost"]
                equity += pnl
                rets.append(pnl / pos["cost"] if pos["cost"] else 0.0)
                trades.append({"opened": candles[pos["opened_i"]].t, "closed": k.t,
                               "entry": pos["entry"], "exit": fill, "ret": pnl / pos["cost"],
                               "reason": reason})
                pos = None
        if pos is None and i >= from_index and entries[i - 1] and a[i - 1]:
            fill = k.o * (1 + SLIP)
            stop = fill - stop_mult * a[i - 1]
            if stop <= 0 or fill <= stop:
                curve.append(equity)
                continue
            risk_cash = RISK_PER_TRADE * equity
            units = risk_cash / (fill - stop)
            cost = units * fill * (1 + FEE)
            if cost > equity:  # no leverage: cap notional at equity
                units = equity / (fill * (1 + FEE))
                cost = units * fill * (1 + FEE)
            pos = {"entry": fill, "stop": stop, "units": units, "cost": cost, "opened_i": i}
        curve.append(equity)
    return {"total": total_return(curve), "trades": len(trades),
            "wins": sum(1 for t in trades if t["ret"] > 0), "drawdown": max_drawdown(curve),
            "sharpe": sharpe(rets)}, trades, curve


def buy_hold(candles, from_index):
    sl = candles[from_index:]
    if len(sl) < 2:
        return 0.0
    return (sl[-1].c * (1 - SLIP) * (1 - FEE)) / (sl[0].o * (1 + SLIP) * (1 + FEE)) - 1


def breakout50(candles, from_index):
    n = 50
    entries = [False] * len(candles)
    exits = [False] * len(candles)
    for i in range(n, len(candles)):
        entries[i] = candles[i].c > max(x.h for x in candles[i - n:i])
        exits[i] = candles[i].c < min(x.l for x in candles[i - n:i])
    return simulate(candles, entries, exits, {"time_stop": 1000}, from_index=from_index)[0]["total"]


def _grid(defaults: dict):
    """A small grid: each knob at 0.7x, 1.0x, 1.3x of its default (ints kept integer)."""
    keys = list(defaults)
    combos = [dict(defaults)]
    for key in keys:
        if key == "time_stop":
            continue
        base = defaults[key]
        for f in (0.7, 1.3):
            v = round(base * f) if float(base).is_integer() else base * f
            c = dict(defaults)
            c[key] = v
            combos.append(c)
    # de-dup
    seen, out = set(), []
    for c in combos:
        key = tuple(sorted(c.items()))
        if key not in seen:
            seen.add(key)
            out.append(c)
    return out


def neighbours_ok(mod, candles, knobs, split):
    """Shift each knob -20/0/+20%; every neighbour must stay profitable in-sample."""
    for key, base in knobs.items():
        if key == "time_stop":
            continue
        for f in (0.8, 1.0, 1.2):
            c = dict(knobs)
            c[key] = round(base * f) if float(base).is_integer() else base * f
            # neighbours are judged in-sample only (the training window)
            m = simulate(candles[:split], mod.entries(candles[:split], c), mod.exits(candles[:split], c), c)[0]
            if m["total"] <= 0:
                return False
    return True


def walk_forward(mod, candles):
    split = int(len(candles) * (1 - HOLDOUT))
    train = candles[:split]
    trials = []
    best = None
    for knobs in _grid(mod.KNOBS):
        m = simulate(train, mod.entries(train, knobs), mod.exits(train, knobs), knobs)[0]
        trials.append((knobs, m))
        if m["trades"] >= MIN_TRADES and (best is None or m["total"] > best[1]["total"]):
            best = (knobs, m)
    if best is None:
        return {"pass": False, "reason": "too few trades in training", "trials": trials, "knobs": mod.KNOBS}
    knobs = best[0]
    hold = simulate(candles, mod.entries(candles, knobs), mod.exits(candles, knobs), knobs, from_index=split)[0]
    bh = buy_hold(candles, split)
    bo = breakout50(candles, split)
    nb = neighbours_ok(mod, candles, knobs, split)
    gates = {
        "holdout_profit": hold["total"] > 0,
        "beats_buy_hold": hold["total"] > bh,
        "beats_breakout50": hold["total"] > bo,
        "neighbours_profitable": nb,
        "enough_trades": hold["trades"] >= MIN_TRADES,
    }
    return {"pass": all(gates.values()), "gates": gates, "knobs": knobs, "holdout": hold,
            "buy_hold": bh, "breakout50": bo, "trials": trials, "split": split}


def main():
    os.makedirs(os.path.join(DESK, "reports"), exist_ok=True)
    trials_path = os.path.join(DESK, "reports", "trials.csv")
    winners_path = os.path.join(DESK, "reports", "winners.csv")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    tf = open(trials_path, "w", newline="")
    tw = csv.writer(tf)
    tw.writerow(["utc", "market", "strategy", "knobs", "window", "total", "trades", "wins", "drawdown"])
    winners = []
    graveyard = []
    for market in MARKETS:
        path = os.path.join(DESK, "data", f"{market}_1h.csv")
        if not os.path.exists(path):
            print(f"skip {market}: no data (run data/fetch_data.py)")
            continue
        candles = load_candles(path)
        if len(candles) < 400:
            print(f"skip {market}: only {len(candles)} candles")
            continue
        for sid in STRATEGIES:
            mod = importlib.import_module(f"strategies.{sid}")
            r = walk_forward(mod, candles)
            for knobs, m in r.get("trials", []):
                tw.writerow([now, market, sid, knobs, "train", f"{m['total']:.4f}", m["trades"], m["wins"], f"{m['drawdown']:.4f}"])
            if "holdout" in r:
                h = r["holdout"]
                tw.writerow([now, market, sid, r["knobs"], "holdout", f"{h['total']:.4f}", h["trades"], h["wins"], f"{h['drawdown']:.4f}"])
                line = (f"{market} {sid}: holdout {h['total']*100:+.1f}% ({h['wins']}/{h['trades']}), "
                        f"buy-hold {r['buy_hold']*100:+.1f}%, breakout50 {r['breakout50']*100:+.1f}%, "
                        f"gates {r['gates']}")
                print(("PASS " if r["pass"] else "fail ") + line)
                if r["pass"]:
                    winners.append([market, sid, r["knobs"], f"{h['total']:.4f}", h["trades"], h["wins"], f"{h['drawdown']:.4f}", now])
                else:
                    graveyard.append(f"- {now} {line}")
            else:
                print(f"fail {market} {sid}: {r['reason']}")
                graveyard.append(f"- {now} {market} {sid}: {r['reason']}")
    tf.close()
    with open(winners_path, "w", newline="") as wf:
        w = csv.writer(wf)
        w.writerow(["market", "strategy", "knobs", "holdout_return", "trades", "wins", "drawdown", "utc"])
        w.writerows(winners)
    if graveyard:
        with open(os.path.join(DESK, "ideas", "graveyard.md"), "a") as gf:
            gf.write("\n".join(graveyard) + "\n")
    print(f"\n{len(winners)} strategy/market pair(s) passed every gate. See reports/winners.csv.")


if __name__ == "__main__":
    main()
