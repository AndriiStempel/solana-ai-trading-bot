"""Mean reversion: buy a sharp RSI oversold dip below the moving average; exit back at the
average or on the time-stop. Edge: short-term overreaction snaps back. Three knobs."""
from common import Candle, rsi, sma
from strategies import Strategy

KNOBS = {"rsi_low": 30, "sma_period": 48, "time_stop": 48}


def entries(candles: list[Candle], knobs: dict) -> list[bool]:
    close = [k.c for k in candles]
    r = rsi(close, 14)
    m = sma(close, int(knobs["sma_period"]))
    out = [False] * len(candles)
    for i in range(len(candles)):
        if r[i] is None or m[i] is None:
            continue
        # mean-revert regime gate: price is below its average, and momentum is washed out
        out[i] = r[i] < knobs["rsi_low"] and close[i] < m[i]
    return out


def exits(candles: list[Candle], knobs: dict) -> list[bool]:
    close = [k.c for k in candles]
    m = sma(close, int(knobs["sma_period"]))
    out = [False] * len(candles)
    for i in range(len(candles)):
        if m[i] is None:
            continue
        out[i] = close[i] >= m[i]  # back to the average
    return out


STRATEGY = Strategy(id="mean_revert_rsi", regime="mean-revert", knobs=KNOBS, entries=entries, exits=exits)
