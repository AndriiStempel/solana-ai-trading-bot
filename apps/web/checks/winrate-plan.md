# A win rate above 65%. Written before any variant was run and before the older candles were opened (28 December 2026)

Question: is there a version of the rebound style where more than 65% of closed trades end in profit after costs, without a worse total?
Small targets with wide stops give a high win rate almost by themselves and can still lose money, so the win rate alone decides nothing.

Variants, 216 in all, run in the bot itself with its costs and limits:
fall 3, 3.5, 4 usual deviations × target +2, 3, 4, 5, 6, 8% × stop −10, −15% × longest hold 24, 48, 72 h × swapping out the worst trade on or off.
For them the check "target at least 1.2 times the stop" is off, since it forbids such trades. "Target covers costs 4 times" stays on.

Choosing: 28 May to 28 December 2026, all seen before. Four recordings, trades and results joined. Among variants with a win rate
above 65%, at least 100 trades and a largest drawdown up to 15%, the highest joined total wins. If none has 65%, the highest win rate with a total above zero.

Set aside: 1 January 2025 to 27 May 2026, never opened. Hourly Binance candles (data.binance.vision) of the bot's coins that were listed there,
plus Solana coins of that time that the bot does not follow today, so that the past is not made only of today's survivors. Those get the depth of the
costliest coin the style may buy. Prices are from another exchange, today's depth stands in for the past one.

The choice and the current style are run once on the set-aside period. The choice becomes the default only if there
its win rate is above 65% AND its total is not below the current style's. Trades still open at the end are closed and counted. Reported whatever it shows.
