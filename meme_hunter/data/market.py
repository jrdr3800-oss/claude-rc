"""Market data facade. `LiveMarket` talks to real APIs; `SimMarket` is an offline synthetic market
(including rugs, honeypots, pump-and-dumps) used for demos and tests. Engines only see this interface."""
from __future__ import annotations

import math
import random
import time
from dataclasses import dataclass, field

from ..models import Quote, TokenSnapshot
from .dexscreener import DexScreenerSource
from .jupiter import JupiterQuotes
from .solana_rpc import SolanaRPC


def amm_quote(usd_in: float, liquidity_usd: float, fee_pct: float) -> Quote:
    """Constant-product estimate when no live quote exists. Each side of the pool holds liquidity/2."""
    reserve = max(liquidity_usd / 2, 1e-9)
    out = usd_in * reserve / (reserve + usd_in) * (1 - fee_pct / 100)
    impact = usd_in / (reserve + usd_in) * 100
    return Quote(usd_in, out, impact, "model")


class LiveMarket:
    def __init__(self, chain: str, rpc_url: str):
        self.dex = DexScreenerSource(chain)
        self.rpc = SolanaRPC(rpc_url)
        self.jup = JupiterQuotes()
        self._decimals: dict[str, int] = {}
        self.watch: list[str] = []

    def now(self) -> float:
        return time.time()

    def step(self) -> None:
        pass

    def discover(self, extra: list[str] | None = None) -> list[TokenSnapshot]:
        fresh = self.dex.discover_addresses()
        for a in fresh + (extra or []):
            if a not in self.watch:
                self.watch.append(a)
        self.watch = self.watch[-150:]
        return self.dex.snapshots(self.watch)

    def mint_facts(self, mint: str) -> dict:
        info = self.rpc.mint_info(mint)
        self._decimals[mint] = info["decimals"]
        return info

    def holders(self, mint: str) -> list[dict]:
        return self.rpc.largest_holders(mint)

    def buy_quote(self, snap: TokenSnapshot, usd: float) -> Quote:
        dec = self._decimals.get(snap.token_address) or self.mint_facts(snap.token_address)["decimals"]
        return self.jup.buy(snap.token_address, dec, usd, snap.price_usd)

    def sell_quote(self, snap: TokenSnapshot, token_qty: float) -> Quote:
        dec = self._decimals.get(snap.token_address) or self.mint_facts(snap.token_address)["decimals"]
        return self.jup.sell(snap.token_address, dec, token_qty, snap.price_usd)

    def market_change_h1(self) -> float:
        return self.dex.sol_change_h1()


# --------------------------------------------------------------------------- simulator

ARCHETYPES = ["organic", "organic", "breakout", "pump_dump", "rug", "honeypot", "mint_open",
              "whale_heavy", "dud", "dud", "slow_bleed"]


@dataclass
class SimToken:
    address: str
    symbol: str
    kind: str
    born_tick: int
    price: float
    liquidity: float
    supply: int = 1_000_000_000
    history: list = field(default_factory=list)  # (tick, price, buys, sells, vol)
    event_tick: int = 0
    rugged: bool = False


class SimMarket:
    TICK_SECONDS = 20

    def __init__(self, seed: int = 7, n_tokens: int = 24, start: float = 1_750_000_000.0):
        self.rng = random.Random(seed)
        self.tick = 0
        self.start = start
        self.tokens: dict[str, SimToken] = {}
        self.sol_trend = 0.0
        for i in range(n_tokens):
            self._spawn(i, born=-self.rng.randint(20, 400))

    def now(self) -> float:
        return self.start + self.tick * self.TICK_SECONDS

    def _spawn(self, i: int, born: int) -> None:
        kind = self.rng.choice(ARCHETYPES)
        addr = f"SIM{i:03d}{kind[:4].upper()}" + "x" * 30
        t = SimToken(addr, f"SIM{i}", kind, born, price=self.rng.uniform(0.0001, 0.01),
                     liquidity=self.rng.uniform(30_000, 400_000))
        t.event_tick = self.rng.randint(40, 160)
        self.tokens[addr] = t
        for _ in range(max(0, -born)):
            self._evolve(t, warmup=True)

    def _evolve(self, t: SimToken, warmup: bool = False) -> None:
        r = self.rng
        age = len(t.history)
        drift, vol, buys, sells = 0.0, 0.02, r.randint(3, 12), r.randint(3, 12)
        if t.kind == "organic":
            drift, buys = 0.004, buys + 5
        elif t.kind == "breakout":
            if not warmup and t.event_tick <= self.tick < t.event_tick + 40:
                drift, buys, vol = 0.02, buys + 25, 0.03
                t.liquidity *= 1.01
            else:
                vol = 0.008
        elif t.kind == "pump_dump":
            if not warmup and t.event_tick <= self.tick < t.event_tick + 15:
                drift, buys = 0.05, buys + 30
            elif not warmup and self.tick >= t.event_tick + 15:
                drift, sells = -0.06, sells + 30
                t.liquidity *= 0.97
        elif t.kind == "rug" and not warmup and self.tick >= t.event_tick and not t.rugged:
            t.rugged = True
            t.liquidity *= 0.03
            t.price *= 0.05
        elif t.kind == "slow_bleed":
            drift, sells = -0.004, sells + 4
        elif t.kind in ("honeypot",):
            drift, buys, sells = 0.01, buys + 15, 0
        drift += self.sol_trend * 0.3
        t.price = max(t.price * math.exp(drift + r.gauss(0, vol)), 1e-12)
        if t.rugged:
            buys, sells = 0, r.randint(0, 3)
        t.liquidity = max(t.liquidity * (1 + r.gauss(0, 0.004)), 100)
        t.history.append((age, t.price, buys, sells, (buys + sells) * r.uniform(40, 160)))

    def step(self) -> None:
        self.tick += 1
        self.sol_trend = 0.98 * self.sol_trend + self.rng.gauss(0, 0.0002)
        for t in self.tokens.values():
            self._evolve(t)
        if self.tick % 30 == 0:  # new launches keep arriving
            self._spawn(len(self.tokens), born=-self.rng.randint(20, 60))

    def _snap(self, t: SimToken) -> TokenSnapshot:
        h = t.history
        def window(n):
            seg = h[-n:]
            p0 = seg[0][1] if seg else t.price
            return ((t.price / p0 - 1) * 100, sum(x[2] for x in seg), sum(x[3] for x in seg), sum(x[4] for x in seg))
        w = {"m5": window(15), "h1": window(180), "h6": window(1080), "h24": window(4320)}
        return TokenSnapshot(
            chain="solana", token_address=t.address, symbol=t.symbol, name=f"Sim {t.kind}",
            pair_address="POOL" + t.address[:10], dex="simdex", price_usd=t.price, liquidity_usd=t.liquidity,
            market_cap_usd=t.price * t.supply * 1e-3,
            pair_created_ms=int((self.now() - len(h) * self.TICK_SECONDS) * 1000),
            volume={k: v[3] for k, v in w.items()}, price_change={k: v[0] for k, v in w.items()},
            buys={k: v[1] for k, v in w.items()}, sells={k: v[2] for k, v in w.items()},
            observed_at=self.now(), source="simulator",
        )

    def discover(self, extra: list[str] | None = None) -> list[TokenSnapshot]:
        return [self._snap(t) for t in self.tokens.values()]

    def mint_facts(self, mint: str) -> dict:
        t = self.tokens[mint]
        return {"decimals": 6, "supply": t.supply,
                "mint_authority": "DevWallet111" if t.kind == "mint_open" else None,
                "freeze_authority": None, "is_token2022": False, "extensions": []}

    def holders(self, mint: str) -> list[dict]:
        t = self.tokens[mint]
        pool = {"account": "vault", "owner": "POOL" + t.address[:10], "amount": int(t.supply * 0.25)}
        top = 0.40 if t.kind == "whale_heavy" else 0.03
        rows = [pool, {"account": "a0", "owner": "W0", "amount": int(t.supply * top)}]
        rows += [{"account": f"a{i}", "owner": f"W{i}", "amount": int(t.supply * 0.015)} for i in range(1, 19)]
        return rows

    def buy_quote(self, snap: TokenSnapshot, usd: float) -> Quote:
        return amm_quote(usd, self.tokens[snap.token_address].liquidity, 0.25)

    def sell_quote(self, snap: TokenSnapshot, token_qty: float) -> Quote:
        t = self.tokens[snap.token_address]
        usd = token_qty * t.price
        if t.kind == "honeypot":
            return Quote(usd, 0.0, 100.0, "model", route_ok=False)
        return amm_quote(usd, t.liquidity, 0.25)

    def market_change_h1(self) -> float:
        return self.sol_trend * 0.3 * 180 * 100  # same drift the tokens feel, per hour
