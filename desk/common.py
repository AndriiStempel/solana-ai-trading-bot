"""Shared helpers: candles, indicators, CSV. Pure stdlib, no look-ahead by construction.

Every indicator returns a list aligned to the candles, with ``None`` until it has enough
history. Index i of any indicator uses candles[:i+1] only, so a value is known at the close
of bar i and never peeks forward.
"""
from __future__ import annotations

import csv
import math
import os
from dataclasses import dataclass

DESK = os.path.dirname(os.path.abspath(__file__))


@dataclass(frozen=True)
class Candle:
    t: int  # open time, ms UTC
    o: float
    h: float
    l: float
    c: float
    v: float


def load_candles(path: str) -> list[Candle]:
    out: list[Candle] = []
    with open(path, newline="") as f:
        for row in csv.reader(f):
            if not row or not row[0].lstrip("-").isdigit():
                continue
            t, o, h, l, c, v = (float(x) for x in row[:6])
            if o > 0 and h > 0 and l > 0 and c > 0:  # drop broken prints, keep real crashes
                out.append(Candle(int(t), o, h, l, c, v))
    out.sort(key=lambda x: x.t)
    return out


def save_candles(path: str, candles: list[Candle]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        for k in candles:
            w.writerow([k.t, k.o, k.h, k.l, k.c, k.v])


def ema(values: list[float], period: int) -> list[float | None]:
    k = 2 / (period + 1)
    out: list[float | None] = []
    prev = 0.0
    run = 0.0
    for i, v in enumerate(values):
        if i < period - 1:
            run += v
            out.append(None)
        elif i == period - 1:
            prev = (run + v) / period
            out.append(prev)
        else:
            prev = v * k + prev * (1 - k)
            out.append(prev)
    return out


def sma(values: list[float], period: int) -> list[float | None]:
    out: list[float | None] = []
    run = 0.0
    for i, v in enumerate(values):
        run += v
        if i >= period:
            run -= values[i - period]
        out.append(run / period if i >= period - 1 else None)
    return out


def rsi(values: list[float], period: int = 14) -> list[float | None]:
    out: list[float | None] = [None]
    gain = loss = 0.0
    for i in range(1, len(values)):
        d = values[i] - values[i - 1]
        if i <= period:
            gain += max(d, 0) / period
            loss += max(-d, 0) / period
            out.append(None if i < period else _rsi(gain, loss))
        else:
            gain = (gain * (period - 1) + max(d, 0)) / period
            loss = (loss * (period - 1) + max(-d, 0)) / period
            out.append(_rsi(gain, loss))
    return out


def _rsi(gain: float, loss: float) -> float:
    return 50.0 if gain + loss == 0 else 100 * gain / (gain + loss)


def atr(candles: list[Candle], period: int = 14) -> list[float | None]:
    """Average true range in price units, Wilder's smoothing."""
    out: list[float | None] = []
    avg = 0.0
    for i, k in enumerate(candles):
        prev = candles[i - 1].c if i else k.o
        tr = max(k.h, prev) - min(k.l, prev)
        avg = avg + tr / period if i < period else (avg * (period - 1) + tr) / period
        out.append(None if i < period - 1 else avg)
    return out


def total_return(equity: list[float]) -> float:
    return equity[-1] / equity[0] - 1 if equity and equity[0] else 0.0


def max_drawdown(equity: list[float]) -> float:
    peak = equity[0] if equity else 0.0
    dd = 0.0
    for v in equity:
        peak = max(peak, v)
        if peak > 0:
            dd = max(dd, 1 - v / peak)
    return dd


def sharpe(returns: list[float], periods_per_year: int = 24 * 365) -> float:
    """Annualised Sharpe of a list of per-trade or per-bar returns. 0 if undefined."""
    n = len(returns)
    if n < 2:
        return 0.0
    mean = sum(returns) / n
    var = sum((r - mean) ** 2 for r in returns) / (n - 1)
    sd = math.sqrt(var)
    return 0.0 if sd == 0 else (mean / sd) * math.sqrt(periods_per_year)
