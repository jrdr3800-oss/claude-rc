"""DEX Screener client: discovery feeds + normalised pair snapshots. Docs: https://docs.dexscreener.com/api/reference"""
from __future__ import annotations

import time

from ..models import TokenSnapshot
from .http import request_json

BASE = "https://api.dexscreener.com"
WINDOWS = ("m5", "h1", "h6", "h24")


def _f(x) -> float:
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def parse_pair(pair: dict, now: float | None = None) -> TokenSnapshot | None:
    base = pair.get("baseToken") or {}
    if not base.get("address") or not pair.get("priceUsd"):
        return None
    txns = pair.get("txns") or {}
    return TokenSnapshot(
        chain=pair.get("chainId", ""),
        token_address=base["address"],
        symbol=base.get("symbol", "?"),
        name=base.get("name", "?"),
        pair_address=pair.get("pairAddress", ""),
        dex=pair.get("dexId", ""),
        price_usd=_f(pair.get("priceUsd")),
        liquidity_usd=_f((pair.get("liquidity") or {}).get("usd")),
        market_cap_usd=_f(pair.get("marketCap") or pair.get("fdv")),
        pair_created_ms=int(pair.get("pairCreatedAt") or 0),
        volume={w: _f((pair.get("volume") or {}).get(w)) for w in WINDOWS},
        price_change={w: _f((pair.get("priceChange") or {}).get(w)) for w in WINDOWS},
        buys={w: int((txns.get(w) or {}).get("buys") or 0) for w in WINDOWS},
        sells={w: int((txns.get(w) or {}).get("sells") or 0) for w in WINDOWS},
        observed_at=now or time.time(),
    )


class DexScreenerSource:
    def __init__(self, chain: str = "solana"):
        self.chain = chain

    def discover_addresses(self) -> list[str]:
        """New token profiles + boosted tokens on our chain (deduplicated, newest first)."""
        seen: dict[str, None] = {}
        for path in ("/token-profiles/latest/v1", "/token-boosts/latest/v1", "/token-boosts/top/v1"):
            try:
                rows = request_json(BASE + path)
            except Exception:
                continue
            for row in rows if isinstance(rows, list) else []:
                if row.get("chainId") == self.chain and row.get("tokenAddress"):
                    seen.setdefault(row["tokenAddress"], None)
        return list(seen)

    def snapshots(self, addresses: list[str]) -> list[TokenSnapshot]:
        """Best (highest-liquidity) pair per token. Up to 30 addresses per request."""
        best: dict[str, TokenSnapshot] = {}
        now = time.time()
        for i in range(0, len(addresses), 30):
            chunk = ",".join(addresses[i:i + 30])
            try:
                pairs = request_json(f"{BASE}/tokens/v1/{self.chain}/{chunk}")
            except Exception:
                continue
            for pair in pairs if isinstance(pairs, list) else []:
                snap = parse_pair(pair, now)
                if snap and (snap.token_address not in best or snap.liquidity_usd > best[snap.token_address].liquidity_usd):
                    best[snap.token_address] = snap
        return list(best.values())

    def sol_change_h1(self) -> float:
        snaps = self.snapshots(["So11111111111111111111111111111111111111112"])
        return snaps[0].price_change.get("h1", 0.0) if snaps else 0.0
