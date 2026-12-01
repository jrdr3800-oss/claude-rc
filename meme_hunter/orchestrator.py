"""Central orchestrator: discovery → security → intelligence → strategies → scoring → risk → execution → exits.
Every signal passes through one portfolio-level position manager (no duplicate positions)."""
from __future__ import annotations

import time
from dataclasses import dataclass, field

from . import strategies
from .broker import PaperBroker
from .config import Settings
from .engines import exits, intel, scoring, security
from .engines.risk import RiskEngine, RiskState
from .journal import Journal
from .models import Position, SecurityReport, Signal, TokenSnapshot

TRANSIENT_FAILS = ("pair is only", "liquidity is only")
SECURITY_TTL = 600  # re-check on-chain facts every 10 minutes


@dataclass
class CycleReport:
    regime: str = ""
    scanned: int = 0
    rejected: int = 0
    signals: list[Signal] = field(default_factory=list)
    events: list[str] = field(default_factory=list)


class Orchestrator:
    def __init__(self, settings: Settings, market, journal: Journal, log=print):
        self.s = settings
        self.m = market
        self.j = journal
        self.log = log
        self.history = intel.History()
        self.risk = RiskEngine(settings.risk, settings.engine.kill_switch_file)
        self.broker = PaperBroker(settings.engine.network_fee_usd)
        self.positions: dict[str, Position] = {}
        self.sec_cache: dict[str, tuple] = {}
        self.cash = settings.risk.starting_capital_usd
        self.peak_equity = self.cash
        self.realized_today = 0.0
        self.day = None
        self.consecutive_losses = 0
        self.paused = ""

    # ------------------------------------------------------------------ helpers
    def equity(self, snaps: dict[str, TokenSnapshot]) -> float:
        val = 0.0
        for p in self.positions.values():
            s = snaps.get(p.token_address)
            val += p.qty * (s.price_usd if s else p.entry_price)
        return self.cash + val

    def state(self, equity: float) -> RiskState:
        return RiskState(equity, self.peak_equity, self.cash, self.realized_today, self.consecutive_losses,
                         list(self.positions.values()), self.paused)

    def check_security(self, s: TokenSnapshot, now: float) -> SecurityReport:
        """On-chain facts + sell-route probe are cached for SECURITY_TTL; the rules re-run every cycle
        against the fresh snapshot so liquidity/flow-based red flags are caught immediately."""
        cached = self.sec_cache.get(s.token_address)
        if not cached or now - cached[0] >= SECURITY_TTL:
            facts = self.m.mint_facts(s.token_address)
            holders = self.m.holders(s.token_address)
            probe_qty = 10.0 / s.price_usd if s.price_usd else 0
            sell_ok = bool(probe_qty) and self.m.sell_quote(s, probe_qty).route_ok
            cached = (now, facts, holders, sell_ok)
            self.sec_cache[s.token_address] = cached
        _, facts, holders, sell_ok = cached
        return security.evaluate(s, facts, holders, sell_ok, self.s.safety)

    # ------------------------------------------------------------------ main loop step
    def cycle(self) -> CycleReport:
        self.m.step()
        now = self.m.now()
        rep = CycleReport()
        day = time.strftime("%Y-%m-%d", time.gmtime(now))
        if day != self.day:
            self.day, self.realized_today = day, 0.0

        snaps = self.m.discover(extra=list(self.positions))
        by_addr = {s.token_address: s for s in snaps}
        for s in snaps:
            self.history.add(s)
        rep.scanned = len(snaps)
        rep.regime = intel.regime(self.m.market_change_h1(), snaps)

        self._manage_positions(by_addr, now, rep)

        equity = self.equity(by_addr)
        self.peak_equity = max(self.peak_equity, equity)
        st = self.state(equity)
        halt = self.risk.halted(st)
        if halt:
            rep.events.append(f"⛔ new entries halted: {halt}")
            self.j.commit()
            return rep

        for s in snaps:
            if s.token_address in self.positions or self.j.is_buried(s.token_address):
                continue
            try:
                sig = self._evaluate(s, rep.regime, now, rep)
            except Exception as e:  # one bad token must never kill the loop
                self.j.decision(s.token_address, s.symbol, "evaluate", "error", details={"error": str(e)}, ts=now)
                continue
            if sig:
                rep.signals.append(sig)

        for sig in sorted(rep.signals, key=lambda x: -x.opportunity_score):
            if sig.expired(self.s.engine.signal_ttl_seconds, now):
                continue  # stale signals never trade
            self._try_enter(sig, by_addr[sig.token_address], rep.regime, now, rep)
        self.j.commit()
        return rep

    # ------------------------------------------------------------------ entries
    def _evaluate(self, s: TokenSnapshot, regime: str, now: float, rep: CycleReport) -> Signal | None:
        if s.liquidity_usd < self.s.risk.min_liquidity_usd:
            return None
        sec = self.check_security(s, now)
        if not sec.passed:
            rep.rejected += 1
            permanent = [r for r in sec.hard_fails if not r.startswith(TRANSIENT_FAILS)]
            if permanent:
                self.j.bury(s.token_address, s.symbol, permanent, sec.facts, ts=now)
                self.j.decision(s.token_address, s.symbol, "security", "graveyard", details={"fails": permanent}, ts=now)
            return None

        flow = intel.order_flow(s)
        hist = self.history.get(s.token_address)
        structure = intel.price_structure([h.price_usd for h in hist])
        liq_trend = intel.liquidity_trend(hist)
        if liq_trend <= -50:
            self.j.bury(s.token_address, s.symbol, [f"liquidity pulled ({liq_trend:.0f}% while watched)"], {}, ts=now)
            rep.rejected += 1
            return None
        ctx = strategies.Context(s, flow, structure, liq_trend, intel.lifecycle(s, flow), regime, sec)
        setups = strategies.evaluate_all(ctx)
        if not setups:
            return None
        name, setup = setups[0]

        probe = min(self.s.risk.max_trade_usd, s.liquidity_usd * self.s.risk.max_position_pct_of_liquidity)
        bq = self.m.buy_quote(s, probe)
        sq = self.m.sell_quote(s, bq.out_amount_usd / s.price_usd) if bq.route_ok else None
        if not bq.route_ok or not sq or not sq.route_ok:
            return None
        rt_cost = (1 - sq.out_amount_usd / probe) * 100 + 2 * self.s.engine.network_fee_usd / probe * 100
        total, comp = scoring.score(s, sec, flow, structure, liq_trend, regime, rt_cost, setup.confidence)
        comp["round_trip_cost_pct"] = round(rt_cost, 2)
        outcome = "signal" if total >= self.s.engine.min_opportunity_score else "watch"
        self.j.decision(s.token_address, s.symbol, "score", outcome, name, total,
                        {"components": comp, "reasons": setup.reasons, "lifecycle": ctx.lifecycle}, ts=now)
        if outcome != "signal":
            return None
        return Signal(s.token_address, s.symbol, name, total, comp, setup.reasons, created_at=now,
                      stop_pct=setup.stop_pct, target_pct=setup.target_pct)

    def _try_enter(self, sig: Signal, s: TokenSnapshot, regime: str, now: float, rep: CycleReport):
        st = self.state(self.equity({s.token_address: s}))
        dec = self.risk.size_and_approve(st, s, regime, sig.stop_pct, sig.target_pct, sig.components["round_trip_cost_pct"])
        if not dec.approved:
            self.j.decision(s.token_address, s.symbol, "risk", "rejected", sig.strategy, sig.opportunity_score, {"why": dec.reasons}, ts=now)
            return
        sec = self.check_security(s, now)  # re-verify right before buying
        if not sec.passed:
            return
        q = self.m.buy_quote(s, dec.size_usd)
        value, fee = self.broker.buy(q)
        qty = value / s.price_usd
        pos = Position(None, s.token_address, s.symbol, sig.strategy, entry_price=dec.size_usd / qty, qty=qty,
                       cost_usd=dec.size_usd, entry_liquidity=s.liquidity_usd, opened_at=now,
                       opportunity_score=sig.opportunity_score, peak_price=s.price_usd, fees_usd=fee,
                       last_momentum_at=now, trough_price=s.price_usd)
        pos.id = self.j.open_position(pos, self.broker.mode, sig.components, regime)
        self.j.fill(pos.id, "buy", dec.size_usd, value, s.price_usd, pos.entry_price, q.price_impact_pct, fee, q.source, sig.strategy, ts=now)
        self.cash -= dec.size_usd + fee
        self.positions[s.token_address] = pos
        rep.events.append(f"🟢 BUY {s.symbol} ${dec.size_usd:.2f} via {sig.strategy} (score {sig.opportunity_score}) — "
                          + "; ".join(sig.reasons[:3]))

    # ------------------------------------------------------------------ exits
    def _manage_positions(self, by_addr, now, rep: CycleReport):
        for addr, pos in list(self.positions.items()):
            s = by_addr.get(addr)
            if not s:
                continue
            flow = intel.order_flow(s)
            sq_full = self.m.sell_quote(s, pos.qty)
            decision = exits.decide(pos, s, flow, sq_full.route_ok, now, self.s.exits)
            if not decision:
                continue
            frac, reason = decision
            qty = pos.qty if frac >= 0.999 else pos.qty * frac
            q = sq_full if frac >= 0.999 else self.m.sell_quote(s, qty)
            proceeds, fee = self.broker.sell(q)
            pos.realized_usd += proceeds
            pos.fees_usd += fee
            pos.qty -= qty
            self.cash += proceeds - fee
            self.j.fill(pos.id, "sell", qty * s.price_usd, proceeds, s.price_usd, proceeds / qty if qty else 0,
                        q.price_impact_pct, fee, q.source, reason, ts=now)
            if pos.qty <= 1e-12 or frac >= 0.999:
                net = self.j.close_position(pos, reason, ts=now)
                self.realized_today += net
                self.consecutive_losses = self.consecutive_losses + 1 if net <= 0 else 0
                del self.positions[addr]
                icon = "✅" if net > 0 else "🔴"
                rep.events.append(f"{icon} CLOSE {pos.symbol} net ${net:+.2f} — {reason}")
                if reason.startswith("EMERGENCY"):
                    self.j.bury(addr, pos.symbol, [reason], {"while_holding": True}, ts=now)
            else:
                rep.events.append(f"💰 PARTIAL {pos.symbol} +${proceeds:.2f} — {reason}")
