"""All tunable settings live here so the trading brain never needs editing to change behaviour.

Override any value with a JSON file: `python -m meme_hunter run --config my_settings.json`.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field, fields
from pathlib import Path

USDC_MINT = "EPjFWdd5AufqSSqeM2qJxB4fTB1vHbuyTbYf7hqx8f1v"
SOL_MINT = "So11111111111111111111111111111111111111112"


@dataclass
class RiskSettings:
    starting_capital_usd: float = 1000.0
    max_trade_usd: float = 50.0
    max_trade_pct_of_capital: float = 0.05
    max_open_positions: int = 5
    max_daily_loss_usd: float = 100.0
    max_consecutive_losses: int = 5
    max_drawdown_pct: float = 0.25
    min_liquidity_usd: float = 25_000.0
    max_position_pct_of_liquidity: float = 0.01  # never be more than 1% of the pool
    max_price_impact_pct: float = 2.0
    max_round_trip_cost_pct: float = 6.0  # buy+sell cost via real quotes
    min_reward_to_risk: float = 1.5


@dataclass
class SafetySettings:
    require_mint_authority_revoked: bool = True
    require_freeze_authority_revoked: bool = True
    max_top10_holder_pct: float = 35.0
    max_single_holder_pct: float = 10.0
    min_pair_age_minutes: float = 5.0
    max_pair_age_hours: float = 72.0
    min_liquidity_to_mcap_ratio: float = 0.03
    banned_token2022_extensions: tuple = (
        "permanentDelegate",
        "nonTransferable",
        "transferHook",
        "defaultAccountState",
        "pausable",
    )
    max_transfer_fee_bps: int = 100


@dataclass
class ExitSettings:
    stop_loss_pct: float = 8.0
    take_profit_levels: tuple = ((15.0, 0.33), (30.0, 0.33), (60.0, 1.0))  # (gain %, fraction of remaining to sell)
    trailing_activate_pct: float = 12.0
    trailing_distance_pct: float = 8.0
    max_hold_minutes: float = 90.0
    stale_momentum_minutes: float = 25.0
    emergency_liquidity_drop_pct: float = 30.0


@dataclass
class EngineSettings:
    chain: str = "solana"
    poll_seconds: float = 20.0
    min_opportunity_score: float = 65.0
    signal_ttl_seconds: float = 120.0
    network_fee_usd: float = 0.01  # base + priority fee estimate per Solana tx
    swap_fee_pct: float = 0.25  # used only when no live quote is available
    solana_rpc_url: str = "https://api.mainnet-beta.solana.com"
    db_path: str = "meme_hunter.db"
    kill_switch_file: str = "KILL_SWITCH"


@dataclass
class Settings:
    risk: RiskSettings = field(default_factory=RiskSettings)
    safety: SafetySettings = field(default_factory=SafetySettings)
    exits: ExitSettings = field(default_factory=ExitSettings)
    engine: EngineSettings = field(default_factory=EngineSettings)

    @classmethod
    def load(cls, path: str | None) -> "Settings":
        s = cls()
        if not path:
            return s
        data = json.loads(Path(path).read_text())
        for section in fields(s):
            obj = getattr(s, section.name)
            for key, value in data.get(section.name, {}).items():
                if not hasattr(obj, key):
                    raise ValueError(f"Unknown setting {section.name}.{key}")
                if isinstance(getattr(obj, key), tuple):
                    value = tuple(tuple(v) if isinstance(v, list) else v for v in value)
                setattr(obj, key, value)
        return s

    def to_dict(self) -> dict:
        return asdict(self)
