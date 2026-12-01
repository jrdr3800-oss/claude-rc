"""Exit engine: emergency exits, stop loss, take-profit ladder, trailing stop, reversal and time exits.
Returns (fraction_to_sell, reason) or None. Emergency exits are attempts — a drained pool may not fill."""
from __future__ import annotations

from ..config import ExitSettings
from ..models import Position, TokenSnapshot


def decide(pos: Position, snap: TokenSnapshot, flow: dict, sell_route_ok: bool, now: float,
           cfg: ExitSettings) -> tuple[float, str] | None:
    gain = (snap.price_usd / pos.entry_price - 1) * 100
    pos.peak_price = max(pos.peak_price, snap.price_usd)
    pos.trough_price = min(pos.trough_price or snap.price_usd, snap.price_usd)

    # F. emergencies
    if not sell_route_ok:
        return 1.0, "EMERGENCY: sell route disappeared"
    if pos.entry_liquidity and (1 - snap.liquidity_usd / pos.entry_liquidity) * 100 >= cfg.emergency_liquidity_drop_pct:
        return 1.0, "EMERGENCY: liquidity collapsed"

    # B. stop loss
    if gain <= -cfg.stop_loss_pct:
        return 1.0, f"stop loss ({gain:.1f}%)"

    # C. trailing stop
    peak_gain = (pos.peak_price / pos.entry_price - 1) * 100
    if peak_gain >= cfg.trailing_activate_pct:
        off_peak = (1 - snap.price_usd / pos.peak_price) * 100
        if off_peak >= cfg.trailing_distance_pct:
            return 1.0, f"trailing stop ({off_peak:.1f}% off peak, locked {gain:.1f}%)"

    # A. take-profit ladder
    if pos.tp_hits < len(cfg.take_profit_levels):
        level, frac = cfg.take_profit_levels[pos.tp_hits]
        if gain >= level:
            pos.tp_hits += 1
            return frac, f"take profit +{level:.0f}% (sold {frac:.0%} of remaining)"

    # D. reversal: sellers took over while we're in profit
    if gain > 3 and flow["buy_ratio_m5"] < 0.35 and flow["vol_accel"] > 1.5:
        return 1.0, f"reversal: heavy selling into strength ({gain:.1f}%)"

    # E. time exits
    held_min = (now - pos.opened_at) / 60
    if flow["buy_ratio_m5"] >= 0.55 and flow["vol_accel"] >= 1.0:
        pos.last_momentum_at = now
    if held_min >= cfg.max_hold_minutes:
        return 1.0, f"max hold time ({held_min:.0f} min)"
    if (now - (pos.last_momentum_at or pos.opened_at)) / 60 >= cfg.stale_momentum_minutes and gain < 5:
        return 1.0, "momentum went stale"
    return None
