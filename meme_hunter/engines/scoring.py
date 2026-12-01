"""Opportunity quality score (Score A). Initial design weights — NOT proven; calibrate on out-of-sample results.

Score B (probability of trade success) is estimated empirically by the learning engine from the journal
once enough trades exist; until then we don't pretend to know it."""
from __future__ import annotations

from ..models import SecurityReport, TokenSnapshot

WEIGHTS = {
    "safety": 0.25,
    "liquidity_execution": 0.20,
    "momentum": 0.15,
    "volume_flow": 0.15,
    "wallets": 0.10,
    "market": 0.10,
    "social": 0.05,
}

REGIME_SCORE = {"strong_bull": 90, "weak_bull": 70, "sideways": 50, "bearish": 25, "panic": 0}


def _c(x: float) -> float:
    return max(0.0, min(100.0, x))


def score(snap: TokenSnapshot, sec: SecurityReport, flow: dict, structure: dict, liq_trend: float,
          regime: str, round_trip_cost_pct: float, setup_confidence: float) -> tuple[float, dict]:
    comp = {}
    comp["safety"] = sec.score
    liq_pts = _c(20 * (snap.liquidity_usd > 0) * (len(str(int(snap.liquidity_usd))) - 3))  # 10k→40, 100k→60, 1M→80
    comp["liquidity_execution"] = _c(liq_pts + 20 - 8 * round_trip_cost_pct + min(liq_trend, 10))
    comp["momentum"] = _c(40 + 35 * setup_confidence + (15 if structure.get("trend_up") else 0)
                          + min(snap.price_change["m5"], 15) - max(snap.price_change["h1"] - 80, 0) / 2)
    comp["volume_flow"] = _c(100 * flow["buy_ratio_m5"] * 0.6 + min(flow["vol_accel"], 4) * 10)
    top10 = sec.facts.get("top10_pct", 50)
    comp["wallets"] = _c(100 - top10 * 1.8)  # proxy until full wallet-intel is wired in
    comp["market"] = REGIME_SCORE.get(regime, 50)
    comp["social"] = 50.0  # neutral until a social feed is connected; never drives entries
    total = sum(comp[k] * w for k, w in WEIGHTS.items())
    return round(total, 1), {k: round(v, 1) for k, v in comp.items()}
