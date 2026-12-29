# Hypotheses — ideas waiting for a test

Each idea is one falsifiable sentence with numbers, one regime, and the cheapest test that
would kill it. The research subagent appends here every cycle, with sources and UTC times.
Nothing here is a result; a rule only earns a result after the backtest gates and the
verifier audit.

## Seeded from the existing site work (2026-12-29)

- **Rebound (the live site's default).** Edge: a liquid coin that fell ~3σ over 4h tends to
  snap back within a day. Regime: mean-revert. Kill test: 1h walk-forward with costs on
  SOL/BTC/ETH. Status: on the site it showed no steady profit across 2024–2026 — treat as
  unproven, not a winner. See the project's results page.
- **EMA 9 crossing (owner's rules).** Edge: momentum continuation after a fast/slow EMA
  cross. Regime: trend. Kill test: the `trend_ema` strategy here. Prior honest run on
  SOL/USDC Dec 2026 was ~flat and −25% over Jan 2025–Nov 2026. Re-test here before any weight.

## Format for new ideas (research subagent fills this)

- **<name>.** Edge: <one sentence, with the number that defines it>. Regime: <trend | mean-revert | high-vol>.
  Signals: <which of the 4 scanner signals back it>. Scores: edge _/5, liquidity _/5, cleanliness _/5.
  Sources: <links>. UTC: <timestamp>. Kill test: <the cheapest test>.
