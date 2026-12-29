"""Trend: enter long when the fast EMA crosses above the slow EMA; exit when it crosses back
or the time-stop hits. Edge: momentum persistence in an up regime. Three knobs."""
from common import Candle, ema
from strategies import Strategy

KNOBS = {"fast": 20, "slow": 50, "time_stop": 72}


def _cross(candles: list[Candle], knobs: dict):
    close = [k.c for k in candles]
    f = ema(close, int(knobs["fast"]))
    s = ema(close, int(knobs["slow"]))
    return close, f, s


def entries(candles: list[Candle], knobs: dict) -> list[bool]:
    close, f, s = _cross(candles, knobs)
    out = [False] * len(candles)
    for i in range(1, len(candles)):
        if None in (f[i], s[i], f[i - 1], s[i - 1]):
            continue
        # regime gate: fast above slow now, and the slow line rising
        out[i] = f[i - 1] <= s[i - 1] and f[i] > s[i] and s[i] > s[i - 1]
    return out


def exits(candles: list[Candle], knobs: dict) -> list[bool]:
    close, f, s = _cross(candles, knobs)
    out = [False] * len(candles)
    for i in range(1, len(candles)):
        if None in (f[i], s[i]):
            continue
        out[i] = f[i] < s[i]
    return out


STRATEGY = Strategy(id="trend_ema", regime="trend", knobs=KNOBS, entries=entries, exits=exits)
