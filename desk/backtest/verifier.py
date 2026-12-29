"""Automated leak checks, the part of the verifier's audit that a machine can do.

These do not replace the verifier subagent's judgement; they catch the common, mechanical
mistakes so the agent can focus on the rest.

Run:  cd desk && python3 -m backtest.verifier
"""
from __future__ import annotations

import importlib
import os

from common import DESK, Candle, load_candles

STRATEGIES = ["trend_ema", "mean_revert_rsi", "breakout_range"]


def no_lookahead(mod, candles) -> bool:
    """A decision at bar i must not depend on any bar after i. Compute signals on growing
    prefixes and require the earlier values never change when later candles are added."""
    full_e = mod.entries(candles, mod.KNOBS)
    full_x = mod.exits(candles, mod.KNOBS)
    for cut in (len(candles) // 3, len(candles) // 2, max(len(candles) - 5, 1)):
        if mod.entries(candles[:cut], mod.KNOBS) != full_e[:cut]:
            return False
        if mod.exits(candles[:cut], mod.KNOBS) != full_x[:cut]:
            return False
    return True


def survives_delisting(mod) -> bool:
    """A delisted/zeroed market must be handled, not silently dropped or crash. The loader
    drops non-positive prints; the strategy must still run on what is left."""
    good = [Candle(i * 3600000, 100 + i % 5, 101 + i % 5, 99 + i % 5, 100 + i % 5, 10) for i in range(300)]
    zeroed = good[:150] + [Candle(c.t, 0, 0, 0, 0, 0) for c in good[150:]]  # market dies
    try:
        e = mod.entries(zeroed, mod.KNOBS)
        return len(e) == len(zeroed)
    except Exception:
        return False


def main():
    ok = True
    markets = [f for f in os.listdir(os.path.join(DESK, "data")) if f.endswith("_1h.csv")] if os.path.isdir(os.path.join(DESK, "data")) else []
    for sid in STRATEGIES:
        mod = importlib.import_module(f"strategies.{sid}")
        if not survives_delisting(mod):
            print(f"FAIL {sid}: breaks on a delisted/zeroed market")
            ok = False
        for fn in markets:
            candles = load_candles(os.path.join(DESK, "data", fn))
            if len(candles) < 100:
                continue
            if not no_lookahead(mod, candles):
                print(f"FAIL {sid} on {fn}: a past decision changed when future candles were added (look-ahead)")
                ok = False
        if markets:
            print(f"ok   {sid}: no look-ahead on {len(markets)} market(s), survives delisting")
        else:
            print(f"ok   {sid}: survives delisting (no market data to check look-ahead)")
    print("\nAll leak checks passed." if ok else "\nLEAK CHECKS FAILED.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
