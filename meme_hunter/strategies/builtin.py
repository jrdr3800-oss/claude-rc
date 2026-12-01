"""Built-in entry strategies. Every one requires several independent confirmations — never one indicator."""
from __future__ import annotations

from . import Context, Setup, strategy


def _clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


@strategy("early_momentum")
def early_momentum(c: Context) -> Setup | None:
    s, f = c.snap, c.flow
    if c.lifecycle not in ("early_discovery", "accumulation", "momentum_expansion"):
        return None
    checks = {
        "buyers dominating last 5m": f["buy_ratio_m5"] >= 0.6,
        "volume accelerating": f["vol_accel"] >= 1.5,
        "price up 5m but not parabolic": 2 <= s.price_change["m5"] <= 25,
        "liquidity stable or rising": c.liq_trend_pct > -5,
    }
    if not all(checks.values()):
        return None
    conf = _clamp(0.4 + (f["buy_ratio_m5"] - 0.6) + min(f["vol_accel"], 4) / 10)
    return Setup(conf, [k for k, v in checks.items() if v], stop_pct=8, target_pct=20)


@strategy("breakout")
def breakout(c: Context) -> Setup | None:
    st, f = c.structure, c.flow
    if st["samples"] < 12:
        return None
    checks = {
        "price broke above recent high": st["breakout"],
        "EMA trend up": st["trend_up"],
        "volume expanding on breakout": f["vol_accel"] >= 1.3,
        "buyers still active": f["buy_ratio_m5"] >= 0.55,
        "liquidity not being pulled": c.liq_trend_pct > -3,
    }
    if not all(checks.values()):
        return None
    return Setup(_clamp(0.5 + min(f["vol_accel"], 4) / 10), list(checks), stop_pct=7, target_pct=18)


@strategy("pullback")
def pullback(c: Context) -> Setup | None:
    s, st, f = c.snap, c.structure, c.flow
    checks = {
        "strong 1h trend": s.price_change["h1"] >= 15,
        "controlled 5m dip": -10 <= s.price_change["m5"] <= -2,
        "dip is 4-20% off the high": 4 <= st["drawdown_from_high_pct"] <= 20,
        "buyers still >50% over 1h": f["buy_ratio_h1"] > 0.52,
        "liquidity intact": c.liq_trend_pct > -5,
    }
    if not all(checks.values()):
        return None
    return Setup(0.55, list(checks), stop_pct=9, target_pct=18)


@strategy("consolidation_expansion")
def consolidation_expansion(c: Context) -> Setup | None:
    s, st, f = c.snap, c.structure, c.flow
    checks = {
        "higher lows forming": st["higher_lows"],
        "pressing toward highs": st["near_high"],
        "1h range was tight": abs(s.price_change["h1"]) < 12,
        "volume starting to expand": f["vol_accel"] >= 1.2,
        "buy pressure building": f["buy_ratio_m5"] >= 0.55,
    }
    if not all(checks.values()):
        return None
    return Setup(0.5, list(checks), stop_pct=6, target_pct=15)
