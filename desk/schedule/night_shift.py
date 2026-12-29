"""Night shift — the schedule that runs the overnight loop.

Four jobs on an always-on server (times UTC):
  every 4h  refresh data + run the research scan (Opus agent) to add ideas
  00:00     flag strategies whose live paper average is fading vs their backtest
  03:00     run the verifier (Opus agent) to stress-test the top ideas and re-check flags
  06:00     write reports/brief.md: at most 3 ranked actions, each with evidence

The data refresh, the fade check and the brief skeleton are plain Python and run here. The
research scan and the verifier stress-test are Claude Opus 5.6 subagents — they need Claude
Code running on a schedule (see README). This file does the Python parts and leaves clear
markers for the agent parts; it applies nothing on its own. Nothing changes without the
owner's "yes".

Run one job:  cd desk && python3 -m schedule.night_shift brief
"""
from __future__ import annotations

import csv
import os
import sys
from datetime import datetime, timezone

from common import DESK, load_candles
from engine.paper_engine import Engine

BRIEF = os.path.join(DESK, "reports", "brief.md")
HYPOTHESES = os.path.join(DESK, "ideas", "hypotheses.md")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def refresh_data():
    """Pull fresh candles. The research scan (Opus) runs after this on the real schedule."""
    from data.fetch_data import main as fetch
    fetch()
    print(f"[{_now()}] data refreshed. Next: research scan (Opus agent) adds ideas to ideas/hypotheses.md.")


def flag_fading() -> list[str]:
    """Compare each winner's live paper average per trade with its backtest average."""
    eng = Engine()
    eng.load()
    eng.load_backtest_avgs()
    flags = []
    for key, base in eng.state["backtest_avg"].items():
        r = eng._recent.get(key, [])
        if len(r) >= 10:
            live = sum(r) / len(r)
            if live < 0.5 * base or live < 0:
                flags.append(f"{key}: live {live*100:+.2f}%/trade vs backtest {base*100:+.2f}%/trade")
    print(f"[{_now()}] fading flags: {flags or 'none'}")
    return flags


def stress_test():
    print(f"[{_now()}] stress-test is a verifier (Opus) job: re-run the top 3 ideas on fresh "
          "data and re-check flagged rules. This Python runner only marks it due.")


def write_brief():
    """Assemble a one-screen brief from the real files. Lists facts and the decisions waiting;
    it does not invent numbers and applies nothing."""
    flags = flag_fading()
    winners = []
    wpath = os.path.join(DESK, "reports", "winners.csv")
    if os.path.exists(wpath):
        with open(wpath, newline="") as f:
            winners = list(csv.DictReader(f))
    eng = Engine()
    eng.load()
    lines = [f"# Morning brief — {_now()}", "", "_Paper only. Past paper results do not promise profit. Nothing below is applied without your yes._", ""]
    lines.append(f"**Paper account:** ${eng.state['equity']:.2f} (started $10,000). Open positions: {len(eng.state['positions'])}. Paused strategies: {eng.state['paused'] or 'none'}.")
    lines += ["", "## Up to 3 ranked actions", ""]
    actions = []
    for fl in flags[:3]:
        actions.append((f"Pause the fading strategy — {fl}", "it is underperforming its backtest", "a return to its backtest average would undo this"))
    for w in winners:
        if len(actions) >= 3:
            break
        actions.append((f"Consider live paper weight for {w['strategy']} on {w['market']} (holdout {float(w['holdout_return'])*100:+.1f}%)",
                        "it passed every backtest gate", "a losing live paper run would undo this"))
    if not actions:
        actions = [("No change recommended", "no strategy is fading and no new winner is waiting", "new evidence next cycle could change this")]
    for i, (what, why, undo) in enumerate(actions[:3], 1):
        lines += [f"{i}. **{what}**", f"   - evidence: {why}", f"   - what would undo it: {undo}", ""]
    lines += ["## New winners this cycle", ""]
    lines += ([f"- {w['market']} {w['strategy']}: holdout {float(w['holdout_return'])*100:+.1f}% ({w['wins']}/{w['trades']})" for w in winners] or ["- none"])
    os.makedirs(os.path.dirname(BRIEF), exist_ok=True)
    with open(BRIEF, "w") as f:
        f.write("\n".join(lines) + "\n")
    print(f"[{_now()}] wrote {BRIEF}")


JOBS = {"scan": refresh_data, "flag": flag_fading, "stress": stress_test, "brief": write_brief}


def main():
    job = sys.argv[1] if len(sys.argv) > 1 else "brief"
    if job not in JOBS:
        print(f"unknown job '{job}'. One of: {', '.join(JOBS)}")
        raise SystemExit(2)
    JOBS[job]()


if __name__ == "__main__":
    main()
