"""Backtest honesty: no look-ahead, next-bar fills, costs applied.
Run: cd desk && python3 -m tests.test_backtest"""
import importlib

from backtest import backtest as bt
from backtest.verifier import no_lookahead, survives_delisting
from common import Candle

STRATS = ["trend_ema", "mean_revert_rsi", "breakout_range"]


def wave(n=400):
    import math
    out = []
    for i in range(n):
        p = 100 + 10 * math.sin(i / 7) + i * 0.02
        out.append(Candle(i * 3_600_000, p, p + 1, p - 1, p + 0.5 * math.cos(i / 3), 10 + (i % 5)))
    return out


def test_no_lookahead_all_strategies():
    cs = wave()
    for sid in STRATS:
        mod = importlib.import_module(f"strategies.{sid}")
        assert no_lookahead(mod, cs), f"{sid} peeks forward"
        assert survives_delisting(mod), f"{sid} breaks on a dead market"


def test_fill_is_next_bar_open():
    # entry decided at bar 2 (close) must fill at bar 3's open, with slippage
    cs = [Candle(i * 3_600_000, 100 + i, 100 + i, 100 + i, 100 + i, 10) for i in range(6)]
    entries = [False, False, True, False, False, False]   # decide at bar 2 -> fill at bar 3 open
    exits = [False, False, False, True, False, False]      # decide at bar 3 -> exit at bar 4 open
    _, trades, _ = bt.simulate(cs, entries, exits, {"time_stop": 100}, atr_period=2)
    assert len(trades) == 1
    assert abs(trades[0]["entry"] - cs[3].o * (1 + bt.SLIP)) < 1e-9
    assert abs(trades[0]["exit"] - cs[4].o * (1 - bt.SLIP)) < 1e-9


def test_costs_make_a_flat_trade_lose():
    # constant price: a round trip must lose about 2x(fee+slippage)
    cs = [Candle(i * 3_600_000, 100, 100.5, 99.5, 100, 10) for i in range(8)]
    entries = [False, False, True, False, False, False, False, False]
    exits = [False, False, False, True, False, False, False, False]
    _, trades, _ = bt.simulate(cs, entries, exits, {"time_stop": 100}, atr_period=2)
    assert len(trades) == 1
    expected = (1 - bt.SLIP) * (1 - bt.FEE) / ((1 + bt.SLIP) * (1 + bt.FEE)) - 1
    assert trades[0]["ret"] < 0
    assert abs(trades[0]["ret"] - expected) < 1e-6


def test_stop_counts_before_target():
    # a bar that opens far below the stop fills at its open, not at the stop line
    cs = [Candle(0, 100, 101, 99, 100, 9), Candle(3_600_000, 100, 101, 99, 100, 9),
          Candle(7_200_000, 100, 101, 99, 100, 9), Candle(10_800_000, 80, 81, 79, 80, 9)]
    entries = [False, True, False, False]  # decide bar 1 -> fill bar 2 open; bar 3 gaps below the stop
    exits = [False] * 4
    _, trades, _ = bt.simulate(cs, entries, exits, {"time_stop": 100}, atr_period=2, stop_mult=2.0)
    assert trades and trades[0]["reason"] == "stop"
    assert trades[0]["exit"] <= 80 * (1 - bt.SLIP) + 1e-9


def run():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"backtest: {len(tests)} tests passed")


if __name__ == "__main__":
    run()
