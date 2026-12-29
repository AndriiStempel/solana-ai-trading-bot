# Trading desk — read this first

This folder is a paper-trading research harness. One Lead session (Claude Opus 5.6) finds
and checks ideas; plain Python backtests, sizes and paper-trades the survivors. No real
money and no mainnet until the owner types **go live** in plain words. This file is the
owner's standing answers; every session reads it before acting.

## Markets and data
- Markets: SOL/USDT, BTC/USDT, ETH/USDT (spot). Add more only when the owner asks.
- Candles: 1h for the engine and backtests. Decisions use **closed** candles only.
- Data source: `ccxt` live if reachable, otherwise the public Binance archive
  (`data.binance.vision`, no key). Every number must trace to real candles — never guess
  or invent a price, a fill or a result.

## Paper account and risk limits (the risk wall enforces these, see `risk/risk_wall.py`)
- Paper balance: $10,000 (virtual).
- Risk per trade: 0.5% of balance, sized from a 2×ATR stop.
- Max open positions: 3. Correlated-cluster risk cap: 1% of balance.
- Daily loss stop: −2% (no new trades the rest of that UTC day).
- Max drawdown halt: −10% from the peak (stops the bot until restarted).
- Every order must carry a stop. An order without a stop, or with missing data, is blocked.
- `STOP.flag` in this folder halts everything instantly. Only the owner removes it.

## Hard rules
- Paper only until the owner says go live. The code has no path to a real wallet or mainnet.
- The risk wall is plain Python with no model inside, locked by `.claude/settings.json`.
  Its block beats every agent. Only the owner changes a limit or removes `STOP.flag`.
- No look-ahead: a signal is known at a candle's close and filled at the next candle's open.
- One idea = one edge you can disprove. Log every test to `reports/trials.csv`.
  Dead ideas go to `ideas/graveyard.md`, never recycled.
- Not financial advice. Past paper results do not promise profit.

## Who does what
- Lead (this session): reads this file, runs the 4-question kill-filter, delegates, writes
  `reports/brief.md`. Never places an order.
- `research` subagent (`.claude/agents/research.md`): scans signals, scores ideas, sources them.
- `verifier` subagent (`.claude/agents/verifier.md`): attacks each rule and audits backtests.
- Python parts follow the numbers, not the conversation: `data/`, `strategies/`, `backtest/`,
  `risk/`, `engine/`. See `README.md` for how this maps to the existing site code and what
  needs an always-on server.

## 4-question kill-filter (Lead runs this before any code)
1. What market inefficiency creates this edge?
2. Which exact regime does it fit (trend / mean-revert / high-vol)?
3. What is the cheapest test that kills it fastest?
4. Why isn't it already in `ideas/graveyard.md`?
One weak or missing answer rejects the idea; log why.
