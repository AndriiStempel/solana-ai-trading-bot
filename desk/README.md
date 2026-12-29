# Trading desk — a paper-only research harness

Built from the owner's 8-page guide "Turn Claude Opus 5.6 into a 24/7 Autonomous Trader".
One Lead session (Opus) finds and checks ideas; plain Python backtests, sizes and
paper-trades the survivors. **Paper only. No real wallet, no mainnet, until the owner types
"go live".** Read `CLAUDE.md` first — it holds the markets, limits and rules.

## Layout

| Path | What it is | Model inside? |
| --- | --- | --- |
| `CLAUDE.md` | markets, limits, paper-only rules, the 4-question kill-filter | read by the Lead |
| `.claude/agents/research.md` | scans 4 signals, scores ideas, sources them (every 4h) | Opus |
| `.claude/agents/verifier.md` | attacks each rule, audits backtests | Opus |
| `.claude/settings.json` | deny rules: no reading secrets, no editing `risk/` | — |
| `data/fetch_data.py` | real 1h candles via ccxt or the public Binance archive | no |
| `strategies/*.py` | one rule each, ≤3 knobs, closed candles, 2×ATR stop | no |
| `backtest/backtest.py` | walk-forward 65/35, costs, grid robustness, baselines, gates | no |
| `backtest/verifier.py` | automated look-ahead and survivorship checks | no |
| `risk/risk_wall.py` | hard limits, sizing, STOP.flag — its block beats every agent | no |
| `engine/paper_engine.py` | always-on loop, unique order ids, atomic state, pause-on-fade | no |
| `schedule/night_shift.py` | the 4 overnight jobs (two call the Opus agents) | partly |
| `reports/` | `trials.csv`, `winners.csv`, `risk.log`, `paper_trades.csv`, `brief.md` | — |
| `ideas/` | `hypotheses.md` (waiting) and `graveyard.md` (dead, never recycled) | — |

## What was already in the project, and what is new here

The site (`apps/web`) already had a lot of this in TypeScript: a paper account with the same
honesty rules, risk checks and daily-loss logic (`lib/terminal/engine.ts`), rule-based
strategies and an analyst (`lib/terminal/`), backtests on real candles
(`scripts/crossing.ts`, the forward test), and a transaction-safety guard. **New here** is the
guide's autonomous-harness shape as a standalone, server-runnable Python subsystem: the
`CLAUDE.md` + two subagents, the plain-Python risk wall with unit tests, the walk-forward
backtest gates with a frozen 35% holdout and baseline-beating, the automated leak checks, the
24/7 paper engine with STOP.flag and crash-safe state, and the night-shift schedule. The two
are independent — this folder does not touch the website.

## Run it

```bash
cd desk
python3 -m data.fetch_data 8        # real 1h candles into data/ (ccxt or the archive)
python3 -m backtest.verifier        # leak checks
python3 -m backtest.backtest        # walk-forward gates -> reports/winners.csv, trials.csv
python3 -m tests.test_risk_wall     # each limit blocks a bad order
python3 -m tests.test_backtest
python3 -m tests.test_engine
python3 -m schedule.night_shift brief   # writes reports/brief.md
python3 -m engine.paper_engine      # the 24/7 loop (needs an always-on server)
```

No pip needed — pure standard library. `ccxt` is optional and only used for live data; without
it, data comes from the public Binance archive.

## What the owner must set up (honest limits)

- **An always-on server or VPS.** Our website is on Vercel, which is serverless and cannot run
  a 24/7 loop or a cron. `engine/paper_engine.py` and the night shift will **not** run on
  Vercel. Run them on a small always-on box (a VPS, a Raspberry Pi, or any machine that stays
  on). Example cron for the night shift (UTC), with Claude Code available for the agent jobs:

  ```cron
  0 */4 * * *  cd /path/to/desk && python3 -m schedule.night_shift scan
  0 0   * * *  cd /path/to/desk && python3 -m schedule.night_shift flag
  0 3   * * *  cd /path/to/desk && python3 -m schedule.night_shift stress
  0 6   * * *  cd /path/to/desk && python3 -m schedule.night_shift brief
  ```

- **The research scan and the verifier stress-test are Opus jobs.** They need Claude Code
  running on that server on the schedule (the Python `scan`/`stress` jobs refresh data and mark
  the agent work due; they do not call a model themselves). The Python jobs — data refresh,
  fade flags, the brief skeleton — run without any model.
- **Going live is the owner's word, not a setting here.** There is no real-order code in this
  folder. Even after "go live", the risk wall stays in front of every order.

Not financial advice. Past paper results do not promise profit.
