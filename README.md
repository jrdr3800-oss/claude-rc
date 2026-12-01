# 🧠 Meme Hunter AI

A Solana memecoin **discovery → safety → intelligence → scoring → risk → paper-trading** bot, built from the
Meme Hunter master blueprint. It is a separate project and touches no other trading system.

> ⚠️ **Paper trading only.** Live trading is intentionally disabled until paper results prove positive net
> expectancy after all costs. Memecoins can go to zero in minutes. Nothing here is financial advice.

---

## What you need to download (start here)

| Step | What | Why |
|---|---|---|
| 1 | **A computer** (Mac, Windows or Linux) — or a cheap always-on cloud server later | The bot runs 24/7 in a loop. Phones can't run it, but you can watch results from your phone. |
| 2 | **Python 3.10+** — <https://www.python.org/downloads/> (Mac: `brew install python`) | The bot is pure Python with **zero extra packages**. |
| 3 | **Git** — <https://git-scm.com/downloads> (or GitHub Desktop) | To download this repo and get updates. |
| 4 | *(optional, free)* A Solana RPC key from **Helius** or **QuickNode** | The public RPC rate-limits hard. Set `SOLANA_RPC_URL=...` |
| 5 | *(only when going live, NOT now)* **Phantom** or **Solflare** wallet with a **separate, small** trading wallet | Never use your main wallet. |

DEX Screener and Jupiter quotes need **no API key**.

```bash
git clone https://github.com/jrdr3800-oss/claude-rc.git && cd claude-rc
git checkout claude/clever-bell-y4qai4

python3 -m meme_hunter demo        # offline simulated market — see the whole pipeline work
python3 -m meme_hunter scan        # one live pass over real Solana tokens, ranked
python3 -m meme_hunter run         # live data + PAPER money, loops every 20s (Ctrl+C to stop)
python3 -m meme_hunter report      # win rate, expectancy, profit factor, per strategy & exit reason
python3 -m meme_hunter graveyard   # every token it rejected, and why
python3 -m meme_hunter kill        # emergency stop for new entries (resume: `resume`)
python3 -m pytest -q               # tests
```

Change any setting without touching code: copy values from `meme_hunter/config.py` into a JSON file and run
`python3 -m meme_hunter run --config my_settings.json`, e.g. `{"risk": {"max_trade_usd": 20}}`.

---

## How a token flows through the bot

```
DEX Screener feeds ─► Discovery/watchlist ─► SECURITY (hard gate) ──fail──► 🪦 Token Graveyard
                                               │ pass
                                               ▼
              Intelligence: order flow · volume accel · EMAs/breakouts · liquidity trend · lifecycle · regime
                                               ▼
                    Strategies (plug-ins) ─► Opportunity score + real round-trip cost (Jupiter quotes)
                                               ▼
                         RISK ENGINE (final authority) ─► Paper broker ─► Exit engine ─► Journal/Learning
```

| Blueprint section | Status | Where |
|---|---|---|
| 1 Discovery (new profiles, boosts, watchlist) | ✅ | `data/dexscreener.py` |
| 2 Security: mint/freeze authority, Token-2022 extensions & transfer tax, LP-vs-mcap, holder concentration (pool vaults excluded), honeypot sell-route probe, zero-sells pattern, liquidity-pull detection | ✅ | `engines/security.py` |
| 4–6 Momentum, order flow, liquidity, own EMA/breakout history | ✅ | `engines/intel.py` |
| 8–9 Entry strategies: early momentum, breakout, pullback, consolidation expansion | ✅ | `strategies/builtin.py` |
| 10 Opportunity score (blueprint weights, uncalibrated) | ✅ | `engines/scoring.py` |
| 11 Market regime + lifecycle | ✅ (SOL-based) | `engines/intel.py` |
| 12 Executable pricing: Jupiter buy & sell quotes, price impact, network fees | ✅ | `data/jupiter.py` |
| 13 Exits: emergency, stop, TP ladder, trailing, reversal, max-hold, stale momentum | ✅ | `engines/exits.py` |
| 14 Risk: per-trade/%-capital/%-of-pool sizing, max positions, daily loss, losing streak, drawdown, reward:risk after costs, duplicate guard, regime sizing, kill switch | ✅ | `engines/risk.py` |
| 15 Learning: per-strategy stats, expectancy, profit factor, win-rate confidence interval, MFE/MAE, exit-reason breakdown | ✅ (read side) | `analytics.py` |
| Token Graveyard + full audit trail (decisions, fills, positions) | ✅ | `journal.py` (SQLite) |
| 3 Whale/wallet profiling, wallet clustering | ⏳ next | needs Helius/Birdeye |
| 7 Social sentiment | ⏳ placeholder (neutral, never drives entries) | |
| 16 Historical backtesting with dead tokens | ⏳ | needs historical data source |
| 19 Mobile dashboard | ⏳ | after paper results exist |
| Live execution | 🔒 disabled by design | `broker.py` |

---

## Adding a strategy from a video 🎥

Every strategy is a small plug-in with its own performance record. Send the strategy (paste the transcript,
the steps, or screenshots of the chart setup) and it gets encoded like this:

```python
# meme_hunter/strategies/my_video_strategy.py
from . import Context, Setup, strategy

@strategy("video_dip_reclaim")
def dip_reclaim(c: Context) -> Setup | None:
    checks = {
        "dumped 20%+ in the last hour": c.snap.price_change["h1"] <= -20,
        "buyers back in control": c.flow["buy_ratio_m5"] >= 0.6,
        "volume returning": c.flow["vol_accel"] >= 1.5,
        "liquidity didn't get pulled": c.liq_trend_pct > -5,
    }
    if not all(checks.values()):
        return None
    return Setup(confidence=0.5, reasons=list(checks), stop_pct=10, target_pct=25)
```

Then import it at the bottom of `strategies/__init__.py`. It still has to pass security, scoring and risk —
a video strategy can never skip the safety gate. After 30+ paper trades, `report` shows whether it actually
makes money net of costs.

---

## Going live (later, only if the numbers earn it)

Requirements before anyone writes `LiveBroker`:
1. 100+ paper trades with **positive expectancy after fees & slippage**, and the result holds on a later,
   separate period (out-of-sample).
2. Dedicated hot wallet holding only operating capital; key in server-side secret storage, never in code or logs.
3. Transaction simulation, priority-fee caps, retry limits, confirmation monitoring and balance reconciliation.
4. Start with tiny size; scale only with evidence.

## About the `demo` results

The simulator is a **toy market** whose "organic" and "breakout" tokens are built to trend up, so demo profits
mean nothing about real markets. Its job is to prove the plumbing: rugs, honeypots, open-mint and
whale-heavy tokens are generated on purpose so you can verify they land in the Graveyard and never get bought.
