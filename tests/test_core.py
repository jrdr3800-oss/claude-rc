import os

import pytest

from meme_hunter.config import Settings
from meme_hunter.data.dexscreener import parse_pair
from meme_hunter.data.market import SimMarket, amm_quote
from meme_hunter.engines import exits, security
from meme_hunter.engines.risk import RiskEngine, RiskState
from meme_hunter.journal import Journal
from meme_hunter.models import Position, TokenSnapshot
from meme_hunter.orchestrator import Orchestrator

W = ("m5", "h1", "h6", "h24")


def snap(**kw) -> TokenSnapshot:
    base = dict(chain="solana", token_address="TOK", symbol="TOK", name="t", pair_address="POOL", dex="x",
                price_usd=1.0, liquidity_usd=100_000, market_cap_usd=1_000_000, pair_created_ms=1,
                volume={w: 1000 for w in W}, price_change={w: 0 for w in W},
                buys={w: 10 for w in W}, sells={w: 10 for w in W}, observed_at=10_000_000)
    base.update(kw)
    return TokenSnapshot(**base)


CLEAN_FACTS = {"decimals": 6, "supply": 1000, "mint_authority": None, "freeze_authority": None, "extensions": []}
SPREAD = [{"owner": "POOL", "amount": 300}] + [{"owner": f"w{i}", "amount": 10} for i in range(15)]


def test_clean_token_passes():
    r = security.evaluate(snap(), CLEAN_FACTS, SPREAD, True, Settings().safety)
    assert r.passed and r.score == 100


@pytest.mark.parametrize("facts,holders,sell_ok,needle", [
    ({**CLEAN_FACTS, "mint_authority": "dev"}, SPREAD, True, "mint authority"),
    ({**CLEAN_FACTS, "freeze_authority": "dev"}, SPREAD, True, "freeze authority"),
    ({**CLEAN_FACTS, "extensions": [{"name": "permanentDelegate"}]}, SPREAD, True, "permanentDelegate"),
    (CLEAN_FACTS, SPREAD, False, "SELL route"),
    (CLEAN_FACTS, [{"owner": "whale", "amount": 400}] + SPREAD, True, "single wallet"),
])
def test_hard_fails(facts, holders, sell_ok, needle):
    r = security.evaluate(snap(), facts, holders, sell_ok, Settings().safety)
    assert not r.passed and any(needle in f for f in r.hard_fails)


def test_pool_vault_not_counted_as_whale():
    r = security.evaluate(snap(), CLEAN_FACTS, SPREAD, True, Settings().safety)
    assert r.facts["excluded_infra_pct"] == 30.0 and r.facts["top1_pct"] == 1.0


def test_fake_mcap_vs_liquidity_rejected():
    r = security.evaluate(snap(liquidity_usd=8_000, market_cap_usd=5_000_000), CLEAN_FACTS, SPREAD, True, Settings().safety)
    assert not r.passed


def _pos(**kw):
    p = dict(id=1, token_address="TOK", symbol="TOK", strategy="x", entry_price=1.0, qty=10, cost_usd=10,
             entry_liquidity=100_000, opened_at=10_000_000, opportunity_score=70, peak_price=1.0, last_momentum_at=10_000_000)
    p.update(kw)
    return Position(**p)


FLOW = {"buy_ratio_m5": 0.6, "vol_accel": 1.2}


def test_stop_loss_and_emergency_exits():
    cfg = Settings().exits
    assert exits.decide(_pos(), snap(price_usd=0.9), FLOW, True, 10_000_060, cfg)[1].startswith("stop loss")
    assert "EMERGENCY" in exits.decide(_pos(), snap(), FLOW, False, 10_000_060, cfg)[1]
    assert "EMERGENCY" in exits.decide(_pos(), snap(liquidity_usd=50_000), FLOW, True, 10_000_060, cfg)[1]


def test_trailing_stop_locks_gains():
    cfg = Settings().exits
    p = _pos(peak_price=1.25, tp_hits=3)
    frac, reason = exits.decide(p, snap(price_usd=1.12), FLOW, True, 10_000_060, cfg)
    assert frac == 1.0 and reason.startswith("trailing")


def test_risk_engine_blocks():
    s = Settings()
    eng = RiskEngine(s.risk, "/nonexistent/kill")
    st = RiskState(1000, 1000, 1000, 0, 0, [])
    ok = eng.size_and_approve(st, snap(), "strong_bull", 8, 20, 1.0)
    assert ok.approved and ok.size_usd <= s.risk.max_trade_usd
    assert ok.size_usd <= 100_000 * s.risk.max_position_pct_of_liquidity
    assert not eng.size_and_approve(st, snap(), "panic", 8, 20, 1.0).approved
    assert not eng.size_and_approve(st, snap(liquidity_usd=5_000), "strong_bull", 8, 20, 1.0).approved
    assert not eng.size_and_approve(RiskState(1000, 1000, 1000, -150, 0, []), snap(), "strong_bull", 8, 20, 1).approved
    assert not eng.size_and_approve(RiskState(700, 1000, 700, 0, 0, []), snap(), "strong_bull", 8, 20, 1).approved
    held = RiskState(1000, 1000, 1000, 0, 0, [_pos()])
    assert not eng.size_and_approve(held, snap(), "strong_bull", 8, 20, 1).approved  # duplicate


def test_kill_switch(tmp_path):
    f = tmp_path / "KILL"
    f.write_text("x")
    eng = RiskEngine(Settings().risk, str(f))
    assert "kill switch" in eng.halted(RiskState(1000, 1000, 1000, 0, 0, []))


def test_amm_quote_has_impact():
    q = amm_quote(1000, 20_000, 0.25)
    assert q.out_amount_usd < 1000 and q.price_impact_pct > 5


def test_parse_dexscreener_pair():
    s = parse_pair({"chainId": "solana", "dexId": "raydium", "pairAddress": "P", "priceUsd": "0.01",
                    "baseToken": {"address": "A", "symbol": "AA", "name": "Aa"}, "liquidity": {"usd": 5000},
                    "fdv": 90000, "pairCreatedAt": 1, "txns": {"m5": {"buys": 3, "sells": 1}},
                    "volume": {"h1": 100}, "priceChange": {"m5": 2.5}})
    assert s.price_usd == 0.01 and s.buys["m5"] == 3 and s.market_cap_usd == 90000 and s.volume["h24"] == 0


def test_simulated_run_never_buys_dangerous_tokens(tmp_path):
    s = Settings()
    s.engine.kill_switch_file = str(tmp_path / "KILL")
    j = Journal(str(tmp_path / "t.db"))
    bot = Orchestrator(s, SimMarket(seed=3), j, log=lambda *_: None)
    for _ in range(500):
        bot.cycle()
    kinds = {r["token"][6:10] for r in j.db.execute("SELECT token FROM positions")}
    assert not kinds & {"HONE", "MINT", "WHAL", "RUGx"}
    # accounting: cash + open cost basis reconciles with journal
    closed_net = sum(r["net_pnl_usd"] for r in j.closed_positions())
    open_cost = sum(p.cost_usd + p.fees_usd - p.realized_usd for p in bot.positions.values())
    assert bot.cash == pytest.approx(s.risk.starting_capital_usd + closed_net - open_cost, abs=0.01)
