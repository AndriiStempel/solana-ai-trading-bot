# EMA 9 crossing on SOL/USDC. Written before the first run (29 December 2026)

The rules are Andrii's. Where the text left a choice, it was made here, before any result was known.

- Prices: 15-minute candles of the busiest SOL/USDC pool (Orca, Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE), GeckoTerminal.
  Eight full UTC days, 21 to 28 December 2026. Earlier candles only warm up the averages.
- Buy: the close crosses EMA 9 from below, RSI 14 is under 70, the candle's volume is above the average of the 20 candles before it.
- Sell: the close is below EMA 9 or RSI is over 75.
- Stop −3%, target +6% from the entry. "If it goes our way, hold until target or stop" is read as: a sell signal closes the position
  only when the price is not above the entry. The other reading, every sell signal closes, is run and shown too.
- EMA 21 is computed and drawn. The rules as written do not use it.
- $100 at the start, a trade is 10% of the account (spot, no borrowing), one position at a time. The whole account per trade is run and shown too.
- Costs: 0.1% and $0.0005 on each side.
- No knowledge of the future: a signal comes from closed candles, the fill is the next candle's open. If one candle touches both stop and target, the stop counts.
  A candle that opens beyond the stop fills at its open.
- The same rules also run on SOL/USDT from January 2025 to November 2026 (Binance archive), because eight days prove little.

The result is shown whatever it is. The rules are not tuned afterwards.
