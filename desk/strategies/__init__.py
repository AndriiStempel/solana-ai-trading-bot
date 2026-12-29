"""Strategy rules. Each module exposes a Strategy: at most 3 knobs, closed candles only,
with an entry trigger, a 2xATR stop, a discretionary exit, a time-stop and a regime gate.

A strategy never fills on the bar it decides. `entries(candles, knobs)[i]` and
`exits(candles, knobs)[i]` are known at the close of bar i; the backtest and engine fill at
the open of bar i+1.
"""
from dataclasses import dataclass
from typing import Callable

from common import Candle


@dataclass
class Strategy:
    id: str
    regime: str  # trend | mean-revert | high-vol
    knobs: dict[str, float]
    # each returns a list aligned to candles, using candles[:i+1] only
    entries: Callable[[list[Candle], dict], list[bool]]
    exits: Callable[[list[Candle], dict], list[bool]]
    atr_period: int = 14
    stop_mult: float = 2.0  # stop distance = stop_mult * ATR (the risk wall uses the same)
