"""Checks our indicators against TA-Lib and our result figures against QuantStats.

Run after `npm run experiment`, which writes dist/verify.json:
    pip install -r checks/requirements.txt && python checks/verify.py
"""
import json
import sys

import numpy as np
import pandas as pd
import quantstats as qs
import talib

with open("dist/verify.json") as file:
    data = json.load(file)
worst: dict[str, float] = {}


def compare(name, ours, theirs, scale=1.0):
    ours, theirs = np.array(ours, dtype=float), np.array(theirs, dtype=float)
    both = ~np.isnan(ours) & ~np.isnan(theirs)
    assert both.any(), name
    worst[name] = max(worst.get(name, 0.0), float(np.max(np.abs(ours - theirs)[both] / scale)))


for pair in data["candles"]:
    high, low, close = np.array(pair["bars"], dtype=float).T
    # Scaled up, because TA-Lib treats values near 1e-14 as zero and some tokens cost millionths of a dollar.
    k = 100 / close.mean()
    compare("EMA", np.array(pair["ema"], dtype=float) * k, talib.EMA(close * k, 20), 100)
    # Flat prices: we call them neutral (50), TA-Lib returns 0.
    rsi = talib.RSI(close * k, 14)
    compare("RSI", np.where(rsi == 0, np.nan, np.array(pair["rsi"], dtype=float)), rsi, 100)
    # TA-Lib seeds its MACD differently, the two meet after the first bars.
    compare("MACD", (np.array(pair["macd"], dtype=float) * k)[250:], talib.MACD(close * k)[2][250:], 100)
    compare("True range", np.array(pair["range"], dtype=float)[1:], (talib.TRANGE(high * k, low * k, close * k) / (close * k))[1:])

for run in data["runs"]:
    value = pd.Series(run["hourly"], index=pd.date_range("2026-01-01", periods=len(run["hourly"]), freq="h"))
    steps = value.pct_change().dropna()
    compare("Sharpe", [run["quality"]["sharpe"]], [qs.stats.sharpe(steps, periods=365 * 24)])
    pnl = pd.Series(run["pnl"])
    compare("Profit factor", [run["quality"]["factor"]], [qs.stats.profit_factor(pnl, prepare_returns=False)])
    compare("Payoff", [run["quality"]["payoff"]], [qs.stats.payoff_ratio(pnl, prepare_returns=False)])

print(f"{len(data['candles'])} pairs, {len(data['runs'])} runs, largest difference:")
for name, x in worst.items():
    print(f"  {name:14} {x:.2e}")
bad = [name for name, x in worst.items() if x > 1e-6]
sys.exit(f"Do not match: {', '.join(bad)}" if bad else 0)
