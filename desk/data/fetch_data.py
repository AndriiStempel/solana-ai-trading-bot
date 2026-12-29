"""Fetch real 1h candles into desk/data/. ccxt live if reachable, otherwise the public
Binance archive (data.binance.vision, no key). Never fabricates a candle.

Run:  cd desk && python3 -m data.fetch_data           # last 8 months
      cd desk && python3 -m data.fetch_data 12        # last 12 months
"""
from __future__ import annotations

import io
import os
import sys
import urllib.request
import zipfile
from datetime import datetime, timezone

from common import DESK, Candle, save_candles

MARKETS = ["SOLUSDT", "BTCUSDT", "ETHUSDT"]
# The archive is served from its S3 origin (same files, no key).
ARCHIVE = "https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/spot/monthly/klines"


def _months(n: int) -> list[str]:
    now = datetime.now(timezone.utc)
    out = []
    y, m = now.year, now.month
    for _ in range(n + 1):  # +1: the current month's file usually isn't published yet
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        out.append(f"{y:04d}-{m:02d}")
    return list(reversed(out))


def _parse(csv_text: str) -> list[Candle]:
    out = []
    for line in csv_text.splitlines():
        f = line.split(",")
        if not f or not f[0].lstrip("-").isdigit():
            continue
        t = int(f[0])
        t = t // 1000 if t > 1e14 else t  # some files are microseconds
        o, h, l, c, v = (float(x) for x in f[1:6])
        if o > 0 and h > 0 and l > 0 and c > 0:
            out.append(Candle(t, o, h, l, c, v))
    return out


def _from_archive(market: str, months: list[str]) -> list[Candle]:
    bars: list[Candle] = []
    for mo in months:
        url = f"{ARCHIVE}/{market}/1h/{market}-1h-{mo}.zip"
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                data = r.read()
        except Exception as e:  # noqa: BLE001 — a missing month is normal, skip it
            print(f"  {market} {mo}: {e}")
            continue
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            bars += _parse(z.read(z.namelist()[0]).decode())
    bars.sort(key=lambda x: x.t)
    return bars


def _from_ccxt(market: str, months: int):
    import ccxt  # optional; only if installed and the exchange is reachable

    ex = ccxt.binance()
    symbol = market[:-4] + "/USDT"
    since = ex.milliseconds() - months * 31 * 24 * 3600 * 1000
    rows, out = [], []
    while since < ex.milliseconds():
        batch = ex.fetch_ohlcv(symbol, "1h", since=since, limit=1000)
        if not batch:
            break
        rows += batch
        since = batch[-1][0] + 3600_000
        if len(batch) < 1000:
            break
    for t, o, h, l, c, v in rows:
        if o > 0:
            out.append(Candle(int(t), o, h, l, c, v))
    return out


def fetch(market: str, months: int) -> list[Candle]:
    try:
        bars = _from_ccxt(market, months)
        if bars:
            print(f"  {market}: {len(bars)} candles via ccxt")
            return bars
    except Exception as e:  # noqa: BLE001 — no ccxt or no network; fall back to the archive
        print(f"  {market}: ccxt unavailable ({type(e).__name__}); using the public archive")
    bars = _from_archive(market, _months(months))
    print(f"  {market}: {len(bars)} candles via archive")
    return bars


def main():
    months = int(sys.argv[1]) if len(sys.argv) > 1 else 8
    os.makedirs(os.path.join(DESK, "data"), exist_ok=True)
    for market in MARKETS:
        bars = fetch(market, months)
        if bars:
            save_candles(os.path.join(DESK, "data", f"{market}_1h.csv"), bars)
    print("done")


if __name__ == "__main__":
    main()
