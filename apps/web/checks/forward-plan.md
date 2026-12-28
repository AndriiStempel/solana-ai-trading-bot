# New ideas, compared on new prices. Written before any of them was run (28 December 2026)

## Where the ideas come from

- Hyperliquid, top traders of November 2026 (hyperdash.com/learn/top-hyperliquid-traders-november-2026): most of the top ten's profit came from shorts;
  win rates ran from 43% to 94%, and the biggest losers lost on longs. A leaderboard shows winners only, so this gives ideas, not proof.
- 3,170 large pump.fun wins, $752M (Bitquery, via cryptoslate.com): only 26% passed the checks of a normal trade; the rest were mostly tokens
  received from other addresses or looked coordinated. Copying such wallets is therefore not tried.
- 541 Solana wallets (chaincatcher.com/en/article/2135347): the top ten won 63.6% of trades, and small losses went with a good score.
- Momentum in crypto, 2014 to 2023 (Auckland Centre for Financial Research): the market's 28-day return held for 5 days was the best simple rule after costs.

## Rules, fixed now, one version each

Hourly candles. σ is the deviation of hourly log returns over 96 hours; a move over h hours is measured in σ·√h. A trade is a tenth of the account, up to 5 at once,
a coin rests 3 hours after a trade. Costs: today's pool cost of $1,000 per coin both ways; a short also pays 0.03% a day. Inside one hour a stop counts before a target.

- current: the bot's style. Buy after a 4-hour fall of 3; target +30%, stop −10%, 24 h.
- short: SOL below its 20-day average, coin up 3 over 4 hours: sell short; target 4%, stop 6%, 48 h.
- tide: as "short" while SOL is below its 20-day average; above it, buy after a 4-hour fall of 3; same target, stop and time.
- hedged: coin falls 3 against SOL over 24 hours: buy it and short the same sum of SOL; target +4%, stop −6% on the pair, at hourly closes, 48 h.
- month: every 5 days at midnight UTC, one SOL trade of half the account: long if its 28-day return is above zero, else short. No target or stop.
- weak: every Monday at midnight UTC, short the 5 coins with the worst 14-day return, a tenth each, and hold SOL for the same sum; 7 days.

## Old prices

Used only to throw out. An idea is dropped if, over 2024 and over 2025 to November 2026, it loses in both, or wins under 50% of its trades in both.
What stays is not proven by that: these prices are used up.

## New prices

From 29 December 2026, 00:00 UTC, every remaining idea and the current style run on the same new candles. An idea passes when it has at least 100 closed trades,
wins more than 63% of them after costs, ends above zero, and ends above the current style. No idea is judged before 100 trades.
A changed rule is a new idea and starts from zero. With several ideas running, one can pass by luck, so a pass means a second, equally long run before anything changes in the bot.

## Result on old prices (28 December 2026, `scripts/screen.ts`)

| idea | 2024 | won | 2025 to November 2026 | won |
|---|---|---|---|---|
| current | −24.9% | 40.8% of 218 | −64.7% | 42.1% of 1070 |
| short | −1.4% | 63.4% of 112 | −36.3% | 59.3% of 895 |
| tide | −8.1% | 59.7% of 181 | −58.5% | 57.0% of 1337 |
| hedged | −0.5% | 0 of 1 | −41.5% | 49.5% of 944 |
| month | +13.0% | 52.8% of 72 | −25.4% | 46.0% of 139 |
| weak | −51.8% | 53.4% of 251 | −28.2% | 56.4% of 495 |

Four ideas lost in both and are dropped: short, tide, hedged, weak. "month" stays by the rule, though it won about half of its trades.
None of the five looks promising.

Added after this, before any new price: "deep", the choice of the second round in checks/winrate-plan.md, with the same fixed rule. It was not refuted there,
it only had two trades in 2024. So on new prices run: current, deep, month.

At their past pace 100 trades take about 2 months for current, about 21 months for deep and about 16 months for month.

Data for the new prices: the public daily files of data.binance.vision, which appear about a day later. Rules and start are fixed, so the comparison is
computed from the candles whenever somebody asks for it and needs no process that runs all the time.
