"""Engine: unique order ids, atomic save/restore, STOP.flag halt, pause-on-fade.
Run: cd desk && python3 -m tests.test_engine"""
import os
import tempfile
from collections import deque

from engine import paper_engine as pe
from engine.paper_engine import Engine
from risk.risk_wall import STOP_FLAG
from strategies import Strategy
from common import Candle

TMP = tempfile.mkdtemp()
pe.STATE = os.path.join(TMP, "state.json")
pe.TRADES = os.path.join(TMP, "trades.csv")


def forced():
    # a strategy that says "enter" exactly at bar index 3
    def entries(cs, kn):
        return [i == 3 for i in range(len(cs))]

    def exits(cs, kn):
        return [False] * len(cs)

    s = Strategy(id="forced", regime="trend", knobs={"time_stop": 100}, entries=entries, exits=exits)
    s.atr_period = 2
    return s


def history():
    # bar 3 is the decision bar; bar 4 is where it fills (at bar 4's open)
    return [Candle(i * 3_600_000, 100, 101, 99, 100, 10) for i in range(5)]


def test_unique_order_id_is_retry_safe():
    eng = Engine()
    s, h = forced(), history()
    assert eng.on_closed_candle(s, "SOLUSDT", h) == "fill"
    assert len(eng.state["filled"]) == 1
    # simulate a retry of the very same closed candle after the position was flat again
    eng.state["positions"].clear()
    assert eng.on_closed_candle(s, "SOLUSDT", h) == "skip"  # same decision id, no second fill
    assert len(eng.state["filled"]) == 1


def test_atomic_save_and_restore():
    eng = Engine()
    eng.on_closed_candle(forced(), "SOLUSDT", history())
    eng.save()
    assert os.path.exists(pe.STATE) and not os.path.exists(pe.STATE + ".tmp")
    other = Engine()
    other.load()
    assert other.state["filled"] == eng.state["filled"]
    assert other.state["positions"].keys() == eng.state["positions"].keys()


def test_stop_flag_halts():
    open(STOP_FLAG, "w").close()
    try:
        eng = Engine()
        assert eng.on_closed_candle(forced(), "SOLUSDT", history()) == "halted"
        assert not eng.state["filled"]
    finally:
        os.remove(STOP_FLAG)


def test_pause_when_paper_average_fades():
    eng = Engine()
    key = "forced|SOLUSDT"
    eng.state["backtest_avg"][key] = 0.02  # backtest made +2% a trade
    eng._recent[key] = deque([-0.01] * 20, maxlen=20)  # live paper is losing
    assert eng._is_paused(key)
    assert key in eng.state["paused"]


def run():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"engine: {len(tests)} tests passed")


if __name__ == "__main__":
    run()
