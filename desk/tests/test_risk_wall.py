"""Each hard limit must block a bad order. Run: cd desk && python3 -m tests.test_risk_wall"""
import os

from risk.risk_wall import Account, Order, RiskConfig, check_order, STOP_FLAG

CFG = RiskConfig()


def acct(**kw):
    base = dict(balance=10_000.0, equity=10_000.0, peak_equity=10_000.0, day_pnl=0.0, positions=[])
    base.update(kw)
    return Account(**base)


def good_order():
    return Order(market="SOLUSDT", side="buy", entry=100.0, stop=96.0, atr=2.0)


def ok(order, account):
    return check_order(order, account, CFG, log=False)[0]


def test_good_order_passes():
    assert ok(good_order(), acct())


def test_missing_stop_blocked():
    assert not ok(Order("SOLUSDT", "buy", 100.0, None, 2.0), acct())


def test_stop_not_below_entry_blocked():
    assert not ok(Order("SOLUSDT", "buy", 100.0, 101.0, 2.0), acct())


def test_missing_data_blocked():
    assert not ok(Order("SOLUSDT", "buy", 100.0, 96.0, None), acct())
    assert not ok(Order("SOLUSDT", "buy", 0.0, 0.0, 2.0), acct())


def test_max_positions_blocked():
    pos = [dict(market="BTCUSDT", risk_usd=1.0, cluster="crypto")] * 3
    assert not ok(good_order(), acct(positions=pos))


def test_daily_loss_stop_blocked():
    assert not ok(good_order(), acct(day_pnl=-0.02 * 10_000))


def test_max_drawdown_halt():
    assert not ok(good_order(), acct(equity=8_900.0, peak_equity=10_000.0))  # -11% < -10%


def test_cluster_cap_blocked():
    # one crypto position already risks the full 1% cap; another crypto order must be blocked
    pos = [dict(market="BTCUSDT", risk_usd=0.01 * 10_000, cluster="crypto")]
    assert not ok(good_order(), acct(positions=pos))


def test_stop_flag_halts():
    open(STOP_FLAG, "w").close()
    try:
        assert not ok(good_order(), acct())
    finally:
        os.remove(STOP_FLAG)
    assert ok(good_order(), acct())  # resumes once the flag is gone


def run():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"risk wall: {len(tests)} tests passed")


if __name__ == "__main__":
    run()
