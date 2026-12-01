"""Jupiter quote client — the source of truth for *executable* prices and sell-route existence.

Uses the keyless lite endpoint. Docs: https://dev.jup.ag/docs/swap-api
"""
from __future__ import annotations

from urllib.parse import urlencode

from ..config import USDC_MINT
from ..models import Quote
from .http import HttpError, request_json

QUOTE_URL = "https://lite-api.jup.ag/swap/v1/quote"


class JupiterQuotes:
    def __init__(self, slippage_bps: int = 300):
        self.slippage_bps = slippage_bps

    def _quote(self, input_mint: str, output_mint: str, amount_raw: int) -> dict | None:
        q = urlencode({"inputMint": input_mint, "outputMint": output_mint, "amount": amount_raw,
                       "slippageBps": self.slippage_bps, "restrictIntermediateTokens": "true"})
        try:
            r = request_json(f"{QUOTE_URL}?{q}", retries=2)
        except HttpError:
            return None
        return r if isinstance(r, dict) and r.get("outAmount") else None

    def buy(self, mint: str, decimals: int, usd: float, price_usd: float) -> Quote:
        r = self._quote(USDC_MINT, mint, int(usd * 1e6))
        if not r:
            return Quote(usd, 0.0, 100.0, "jupiter", route_ok=False)
        tokens = int(r["outAmount"]) / 10 ** decimals
        return Quote(usd, tokens * price_usd, float(r.get("priceImpactPct") or 0) * 100, "jupiter")

    def sell(self, mint: str, decimals: int, token_qty: float, price_usd: float) -> Quote:
        r = self._quote(mint, USDC_MINT, int(token_qty * 10 ** decimals))
        if not r:
            return Quote(token_qty * price_usd, 0.0, 100.0, "jupiter", route_ok=False)
        return Quote(token_qty * price_usd, int(r["outAmount"]) / 1e6, float(r.get("priceImpactPct") or 0) * 100, "jupiter")
