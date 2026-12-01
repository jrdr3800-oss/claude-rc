"""Command line:

  python -m meme_hunter demo      --cycles 600     # offline simulated market (no internet needed)
  python -m meme_hunter scan                       # one live pass: show ranked Solana opportunities
  python -m meme_hunter run                        # live data, PAPER trading loop (Ctrl+C to stop)
  python -m meme_hunter report                     # performance: overall / per strategy / exit reasons
  python -m meme_hunter graveyard                  # tokens the bot rejected and why
  python -m meme_hunter kill | resume              # emergency stop for new entries
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

from . import analytics
from .config import Settings
from .journal import Journal
from .orchestrator import Orchestrator


def _market(args, s: Settings):
    if args.cmd == "demo":
        from .data.market import SimMarket
        return SimMarket(seed=args.seed)
    from .data.market import LiveMarket
    return LiveMarket(s.engine.chain, os.environ.get("SOLANA_RPC_URL", s.engine.solana_rpc_url))


def cmd_loop(args, s: Settings):
    if args.cmd == "demo" and s.engine.db_path == "meme_hunter.db":
        s.engine.db_path = "demo.db"
        if os.path.exists("demo.db") and not args.keep:
            os.remove("demo.db")
    j = Journal(s.engine.db_path)
    bot = Orchestrator(s, _market(args, s), j)
    label = "SIMULATED MARKET" if args.cmd == "demo" else "LIVE DATA · PAPER MONEY"
    print(f"🧠 Meme Hunter — {label} — capital ${bot.cash:,.2f} — db {s.engine.db_path}\n")
    cycles = args.cycles if args.cmd == "demo" else (1 if args.cmd == "scan" else 10 ** 9)
    try:
        for i in range(cycles):
            rep = bot.cycle()
            quiet = args.cmd == "demo" and not rep.events
            if args.cmd == "scan":
                rows = j.db.execute("SELECT symbol, token, strategy, score, outcome, details FROM decisions "
                                    "WHERE stage='score' ORDER BY score DESC LIMIT 20").fetchall()
                print(f"regime={rep.regime} scanned={rep.scanned} rejected_by_security={rep.rejected}")
                for r in rows:
                    comp = json.loads(r["details"])["components"]
                    print(f"  {r['score']:5.1f}  {r['outcome']:6}  {r['symbol']:<10} {r['strategy']:<24} "
                          f"safety={comp['safety']:.0f} liq={comp['liquidity_execution']:.0f} rt_cost={comp['round_trip_cost_pct']}%  {r['token']}")
                if not rows:
                    print("  no setups passed safety + strategy filters right now (that's normal — patience is a feature)")
            elif not quiet:
                eq = bot.equity({})
                print(f"[{i:04d}] regime={rep.regime:<11} scanned={rep.scanned:<3} open={len(bot.positions)} "
                      f"cash=${bot.cash:,.2f}")
                for e in rep.events:
                    print("       " + e)
            if args.cmd == "run":
                time.sleep(s.engine.poll_seconds)
    except KeyboardInterrupt:
        print("\nstopped.")
    if args.cmd != "scan":
        print()
        _report(j)


def _report(j: Journal):
    rows = j.closed_positions()
    m = analytics.metrics(rows)
    print("📊 OVERALL (net of fees, slippage and price impact)")
    for k, v in m.items():
        print(f"   {k:<18} {v}")
    if not m["trades"]:
        return
    print("\n📈 BY STRATEGY")
    for name, sm in analytics.by_key(rows, "strategy").items():
        print(f"   {name:<24} trades={sm['trades']:<4} win={sm['win_rate']:.0%} net=${sm['net_pnl_usd']:+.2f} "
              f"PF={sm['profit_factor']} expectancy=${sm['expectancy_usd']:+.3f}")
    print("\n🚪 BY EXIT REASON")
    for k, v in sorted(analytics.exit_reasons(rows).items(), key=lambda x: x[1]["net_usd"]):
        print(f"   {k:<34} n={v['count']:<4} net=${v['net_usd']:+.2f}")
    if not m["enough_data"]:
        print("\n⚠️  Fewer than 30 trades — these numbers are not statistically meaningful yet.")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="meme_hunter")
    ap.add_argument("cmd", choices=["demo", "scan", "run", "report", "graveyard", "kill", "resume"])
    ap.add_argument("--config")
    ap.add_argument("--cycles", type=int, default=720)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--db")
    ap.add_argument("--keep", action="store_true", help="demo: keep previous demo.db")
    args = ap.parse_args(argv)
    s = Settings.load(args.config)
    if args.db:
        s.engine.db_path = args.db

    if args.cmd in ("demo", "scan", "run"):
        return cmd_loop(args, s)
    if args.cmd == "kill":
        open(s.engine.kill_switch_file, "w").write(time.ctime())
        print("⛔ kill switch engaged — no new entries (exits still managed).")
        return
    if args.cmd == "resume":
        if os.path.exists(s.engine.kill_switch_file):
            os.remove(s.engine.kill_switch_file)
        print("▶️  kill switch released.")
        return
    j = Journal(s.engine.db_path)
    if args.cmd == "report":
        _report(j)
    elif args.cmd == "graveyard":
        for r in j.graveyard():
            print(f"🪦 {r['symbol']:<10} x{r['times_rejected']:<3} {r['token']}\n     " + "\n     ".join(json.loads(r["reasons"])))


if __name__ == "__main__":
    sys.exit(main())
