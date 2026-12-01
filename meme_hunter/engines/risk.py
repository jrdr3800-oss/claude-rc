"""Independent risk engine. It has final authority: the strategy/AI side can only *propose* trades."""
from __future__ import annotations

import os
from dataclasses import dataclass

from ..config import RiskSettings
from ..models import Position, TokenSnapshot
from .intel import REGIME_SIZE_MULT


@dataclass
class RiskState:
    equity_usd: float
    peak_equity_usd: float
    cash_usd: float
    realized_today_usd: float
    consecutive_losses: int
    open_positions: list[Position]
    paused_reason: str = ""


@dataclass
class RiskDecision:
    approved: bool
    size_usd: float
    reasons: list[str]


class RiskEngine:
    def __init__(self, cfg: RiskSettings, kill_switch_file: str):
        self.cfg = cfg
        self.kill_switch_file = kill_switch_file

    def halted(self, st: RiskState) -> str:
        if os.path.exists(self.kill_switch_file):
            return "kill switch engaged"
        if st.paused_reason:
            return st.paused_reason
        if -st.realized_today_usd >= self.cfg.max_daily_loss_usd:
            return "max daily loss reached"
        if st.consecutive_losses >= self.cfg.max_consecutive_losses:
            return f"{st.consecutive_losses} consecutive losses"
        dd = 1 - st.equity_usd / st.peak_equity_usd if st.peak_equity_usd else 0
        if dd >= self.cfg.max_drawdown_pct:
            return f"drawdown {dd:.0%} >= limit"
        return ""

    def size_and_approve(self, st: RiskState, snap: TokenSnapshot, regime: str, stop_pct: float,
                         target_pct: float, round_trip_cost_pct: float) -> RiskDecision:
        c = self.cfg
        no = []
        halt = self.halted(st)
        if halt:
            return RiskDecision(False, 0, [f"HALTED: {halt}"])
        if any(p.token_address == snap.token_address for p in st.open_positions):
            no.append("already holding this token (duplicate protection)")
        if len(st.open_positions) >= c.max_open_positions:
            no.append("max open positions")
        if snap.liquidity_usd < c.min_liquidity_usd:
            no.append(f"liquidity ${snap.liquidity_usd:,.0f} < ${c.min_liquidity_usd:,.0f}")
        if round_trip_cost_pct > c.max_round_trip_cost_pct:
            no.append(f"round-trip cost {round_trip_cost_pct:.1f}% too high")
        net_reward = target_pct - round_trip_cost_pct
        net_risk = stop_pct + round_trip_cost_pct
        if net_reward / net_risk < c.min_reward_to_risk:
            no.append(f"net reward:risk {net_reward / net_risk:.2f} < {c.min_reward_to_risk}")
        mult = REGIME_SIZE_MULT.get(regime, 0.5)
        if mult == 0:
            no.append(f"regime '{regime}' blocks new entries")
        if no:
            return RiskDecision(False, 0, no)

        size = min(c.max_trade_usd, st.equity_usd * c.max_trade_pct_of_capital,
                   snap.liquidity_usd * c.max_position_pct_of_liquidity, st.cash_usd)
        size *= mult
        # never risk more than max_trade_pct of the max_trade at the stop
        if size < 5:
            return RiskDecision(False, 0, [f"size ${size:.2f} too small after limits"])
        return RiskDecision(True, round(size, 2), [f"regime x{mult}", f"size ${size:.2f}"])
