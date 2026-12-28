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

## Result of the first round (28 December 2026)

216 variants run; 103 had a win rate above 65%, 91 of those with a total above zero on 28 May to 28 December.
Chosen: fall 3, target +3%, stop −10%, 24 h, no swapping. Seen months: 71.8% of 213 trades won, joined total +18.0%, drawdown 3.6% (current style: 54.1%, +15.8%, 12.1%).
Set aside, 1 January 2025 to 27 May 2026, 46 coins, one run each (HIPPO and BANK were dropped before the run, they are not Solana coins):

| | won | total | drawdown | SOL |
|---|---|---|---|---|
| chosen | 64.1% of 861 | −31.2% | 37.7% | −55.8% |
| current style | 41.3% of 849 | −67.1% | 67.9% | −55.8% |

Failed: the win rate is below 65%. It lost less than the current style, but it lost. The current style lost heavily, so its gain since May was no sign of a lasting edge.

## Second round, written before it was run

1 January 2025 to 30 November 2026 is now for choosing (Binance candles only). Set aside: 1 January to 31 December 2024, not opened yet.
A quick hourly simulation with the bot's costs and trade sizes, where a stop counts before a target inside the same hour, compares:
rebound entries (fall over 4, 8, 24 h; 3, 4, 5 deviations) and dips inside a rise (price above its 200 h average, RSI(2) below 5 or 10);
market filters (none, SOL above its 20-day average, SOL above its 50-day average, coin above its own 20-day average, SOL not down over 5% in a day);
targets +2, 3, 4% or back to the 5 h or 24 h average; stops −10, −15%; longest hold 24, 72 h.
Chosen: win rate above 65%, at least 100 trades, and above zero both before and after 1 January 2026; the best worse half wins.
Then one run in the bot itself on 2024. It becomes the default only if there the win rate is above 65%, the total is above zero and not below the current style's.

## Second round, choosing (28 December 2026)

1100 variants run on 43 coins (RAYSOL dropped as a double of RAY). 473 had a win rate above 65%; 26 of those gained in both parts, most of them with too few trades.
Chosen by the rule above: fall over 24 h of 3 deviations, only when SOL is not down over 5% in a day, sold when the price is back at its 24-hour average,
stop −15%, longest hold 72 h. 65.1% of 109 trades, +18.5% (2025 +15.2%, 2026 +2.8%), drawdown 8.0%.
Before building it into the bot, the same single variant is run on 2024 in the simulation. If it fails there it is not built.

## Result of the second round

2024 in the simulation, 28 coins, SOL +85.7%: the chosen variant traded twice, one won, +0.2%. Failed (50%, and two trades say nothing). It was not built into the bot.
Looked at afterwards on 2024: the first round's choice won 64.1% of 248 trades and lost 27.8%; the current style won 40.8% of 218 and lost 24.8%.
In all 1316 variants were tried. None is confirmed above 65% with a gain. The current style stays the default, but it is not shown to earn.
All prices from January 2024 to December 2026 are now used up; only live results from 29 December are a fair test.
