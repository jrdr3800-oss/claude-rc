"""Execution layer. Only paper trading is implemented. Paper fills use real executable quotes (Jupiter in
live-data mode) rather than the displayed price, and charge network fees on every transaction.

Live execution is deliberately NOT implemented. It should only be added after paper results are validated,
with a dedicated hot wallet, server-side signing, transaction simulation and reconciliation."""
from __future__ import annotations

from .models import Quote


class PaperBroker:
    mode = "paper"

    def __init__(self, network_fee_usd: float):
        self.network_fee_usd = network_fee_usd

    def buy(self, quote: Quote) -> tuple[float, float]:
        """Returns (usd value received at mark, fee)."""
        if not quote.route_ok:
            raise RuntimeError("no buy route")
        return quote.out_amount_usd, self.network_fee_usd

    def sell(self, quote: Quote) -> tuple[float, float]:
        if not quote.route_ok:
            return 0.0, self.network_fee_usd  # failed tx still costs a fee
        return quote.out_amount_usd, self.network_fee_usd


class LiveBroker:
    mode = "live"

    def __init__(self, *_, **__):
        raise NotImplementedError(
            "Live trading is disabled until paper trading shows validated positive net expectancy. "
            "See README → 'Going live'.")
