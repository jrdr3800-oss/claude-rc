from __future__ import annotations

import time
from dataclasses import dataclass, field


@dataclass
class TokenSnapshot:
    """One observation of a token's main pool, normalised from any data source."""

    chain: str
    token_address: str
    symbol: str
    name: str
    pair_address: str
    dex: str
    price_usd: float
    liquidity_usd: float
    market_cap_usd: float
    pair_created_ms: int
    volume: dict  # {"m5":..,"h1":..,"h6":..,"h24":..}
    price_change: dict  # % per window
    buys: dict  # tx counts per window
    sells: dict
    observed_at: float = field(default_factory=time.time)
    source: str = "dexscreener"

    @property
    def age_minutes(self) -> float:
        if not self.pair_created_ms:
            return float("inf")
        return max(0.0, (self.observed_at * 1000 - self.pair_created_ms) / 60_000)


@dataclass
class SecurityReport:
    token_address: str
    passed: bool
    score: float  # 0-100
    hard_fails: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    facts: dict = field(default_factory=dict)


@dataclass
class Quote:
    """Executable swap quote (from Jupiter, or a modelled fallback)."""

    in_amount_usd: float
    out_amount_usd: float
    price_impact_pct: float
    source: str  # "jupiter" | "model"
    route_ok: bool = True


@dataclass
class Signal:
    token_address: str
    symbol: str
    strategy: str
    opportunity_score: float
    components: dict
    reasons: list[str]
    created_at: float = field(default_factory=time.time)
    stop_pct: float = 8.0
    target_pct: float = 20.0

    def expired(self, ttl: float, now: float | None = None) -> bool:
        return ((now or time.time()) - self.created_at) > ttl


@dataclass
class Position:
    id: int | None
    token_address: str
    symbol: str
    strategy: str
    entry_price: float
    qty: float  # token units (price-denominated, i.e. cost_usd / entry_price)
    cost_usd: float
    entry_liquidity: float
    opened_at: float
    opportunity_score: float
    peak_price: float = 0.0
    realized_usd: float = 0.0
    tp_hits: int = 0
    last_momentum_at: float = 0.0
    fees_usd: float = 0.0
    trough_price: float = 0.0

    @property
    def open_qty_value(self) -> float:
        return self.qty * self.entry_price
