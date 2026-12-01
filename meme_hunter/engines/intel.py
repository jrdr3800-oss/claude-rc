"""Market intelligence: momentum, order flow, liquidity health, own price history (EMAs, breakouts),
market regime and token lifecycle. Pure functions over snapshots so they are easy to test."""
from __future__ import annotations

from collections import defaultdict, deque

from ..models import TokenSnapshot


def ema(values: list[float], period: int) -> float:
    if not values:
        return 0.0
    k = 2 / (period + 1)
    e = values[0]
    for v in values[1:]:
        e = v * k + e * (1 - k)
    return e


class History:
    """Rolling per-token snapshot history built from our own polling (lets us compute EMAs/breakouts)."""

    def __init__(self, maxlen: int = 400):
        self.data: dict[str, deque] = defaultdict(lambda: deque(maxlen=maxlen))

    def add(self, s: TokenSnapshot) -> None:
        self.data[s.token_address].append(s)

    def prices(self, addr: str) -> list[float]:
        return [s.price_usd for s in self.data[addr]]

    def get(self, addr: str) -> list[TokenSnapshot]:
        return list(self.data[addr])


def order_flow(s: TokenSnapshot) -> dict:
    b5, s5 = s.buys["m5"], s.sells["m5"]
    b1, s1 = s.buys["h1"], s.sells["h1"]
    buy_ratio_m5 = b5 / max(b5 + s5, 1)
    buy_ratio_h1 = b1 / max(b1 + s1, 1)
    # volume acceleration: last 5m vs the average 5m slice of the last hour
    avg5_in_h1 = s.volume["h1"] / 12 if s.volume["h1"] else 0
    vol_accel = s.volume["m5"] / avg5_in_h1 if avg5_in_h1 else 0.0
    txn_accel = (b5 + s5) / ((b1 + s1) / 12) if (b1 + s1) else 0.0
    return {
        "buy_ratio_m5": buy_ratio_m5,
        "buy_ratio_h1": buy_ratio_h1,
        "vol_accel": vol_accel,
        "txn_accel": txn_accel,
        "vol_to_liq_h1": s.volume["h1"] / s.liquidity_usd if s.liquidity_usd else 0,
        "avg_trade_usd_m5": s.volume["m5"] / max(b5 + s5, 1),
    }


def price_structure(prices: list[float]) -> dict:
    """EMA trend + breakout state from our own history."""
    out = {"samples": len(prices), "ema_fast": 0.0, "ema_slow": 0.0, "trend_up": False,
           "breakout": False, "near_high": False, "drawdown_from_high_pct": 0.0, "higher_lows": False}
    if len(prices) < 6:
        return out
    p = prices[-1]
    out["ema_fast"], out["ema_slow"] = ema(prices[-30:], 9), ema(prices[-60:], 21)
    out["trend_up"] = p > out["ema_fast"] > out["ema_slow"]
    prior = prices[-31:-1] if len(prices) > 31 else prices[:-1]
    hi = max(prior)
    out["breakout"] = p > hi * 1.01
    out["near_high"] = p > hi * 0.97
    out["drawdown_from_high_pct"] = (1 - p / max(max(prices), 1e-18)) * 100
    third = max(len(prices[-30:]) // 3, 1)
    seg = prices[-30:]
    lows = [min(seg[i:i + third]) for i in range(0, len(seg) - third + 1, third)][:3]
    out["higher_lows"] = len(lows) >= 3 and lows[0] < lows[1] < lows[2]
    return out


def liquidity_trend(hist: list[TokenSnapshot]) -> float:
    """% change in pool liquidity across our observed window (negative = being pulled)."""
    if len(hist) < 2 or not hist[0].liquidity_usd:
        return 0.0
    return (hist[-1].liquidity_usd / hist[0].liquidity_usd - 1) * 100


def regime(market_change_h1: float, sample: list[TokenSnapshot]) -> str:
    if market_change_h1 <= -4:
        return "panic"
    breadth = sum(1 for s in sample if s.price_change["h1"] > 0) / max(len(sample), 1)
    if market_change_h1 >= 2 and breadth > 0.55:
        return "strong_bull"
    if market_change_h1 <= -1.5 or breadth < 0.3:
        return "bearish"
    if breadth > 0.5:
        return "weak_bull"
    return "sideways"


REGIME_SIZE_MULT = {"strong_bull": 1.0, "weak_bull": 0.75, "sideways": 0.5, "bearish": 0.25, "panic": 0.0}


def lifecycle(s: TokenSnapshot, flow: dict) -> str:
    if s.age_minutes < 30:
        return "new_launch"
    if s.price_change["h1"] > 40 and flow["buy_ratio_m5"] < 0.45:
        return "distribution"
    if s.price_change["h6"] < -40:
        return "decline"
    if s.price_change["h1"] > 15 and flow["vol_accel"] > 1.2:
        return "momentum_expansion"
    if abs(s.price_change["h1"]) < 8 and flow["buy_ratio_h1"] > 0.55:
        return "accumulation"
    return "early_discovery" if s.age_minutes < 240 else "mature"
