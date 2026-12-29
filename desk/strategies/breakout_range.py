"""Breakout: enter when the close breaks the N-bar high on above-average volume; exit on a
close below the N-bar low or the time-stop. Edge: range expansion after compression. Three knobs."""
from common import Candle
from strategies import Strategy

KNOBS = {"lookback": 20, "vol_mult": 1.0, "time_stop": 48}


def entries(candles: list[Candle], knobs: dict) -> list[bool]:
    n = int(knobs["lookback"])
    out = [False] * len(candles)
    for i in range(n, len(candles)):
        prior = candles[i - n:i]  # strictly before bar i — no peek at the breakout bar's own future
        high = max(k.h for k in prior)
        vol = sum(k.v for k in prior) / n
        out[i] = candles[i].c > high and vol > 0 and candles[i].v > knobs["vol_mult"] * vol
    return out


def exits(candles: list[Candle], knobs: dict) -> list[bool]:
    n = int(knobs["lookback"])
    out = [False] * len(candles)
    for i in range(n, len(candles)):
        low = min(k.l for k in candles[i - n:i])
        out[i] = candles[i].c < low
    return out


STRATEGY = Strategy(id="breakout_range", regime="high-vol", knobs=KNOBS, entries=entries, exits=exits)
