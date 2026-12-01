"""SQLite audit trail: every decision, every fill, every rejected token (the Token Graveyard)."""
from __future__ import annotations

import json
import sqlite3
import time

SCHEMA = """
CREATE TABLE IF NOT EXISTS decisions (
  id INTEGER PRIMARY KEY, ts REAL, token TEXT, symbol TEXT, stage TEXT, outcome TEXT,
  strategy TEXT, score REAL, details TEXT);
CREATE TABLE IF NOT EXISTS positions (
  id INTEGER PRIMARY KEY, token TEXT, symbol TEXT, strategy TEXT, mode TEXT,
  opened_at REAL, closed_at REAL, entry_price REAL, cost_usd REAL, entry_liquidity REAL,
  opportunity_score REAL, components TEXT, regime TEXT, proceeds_usd REAL DEFAULT 0,
  fees_usd REAL DEFAULT 0, net_pnl_usd REAL, mfe_pct REAL, mae_pct REAL, exit_reason TEXT);
CREATE TABLE IF NOT EXISTS fills (
  id INTEGER PRIMARY KEY, position_id INTEGER, ts REAL, side TEXT, usd_in REAL, usd_out REAL,
  expected_price REAL, fill_price REAL, price_impact_pct REAL, fee_usd REAL, quote_source TEXT, reason TEXT);
CREATE TABLE IF NOT EXISTS graveyard (
  token TEXT PRIMARY KEY, symbol TEXT, first_seen REAL, last_seen REAL, times_rejected INTEGER,
  reasons TEXT, facts TEXT);
CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT);
"""


class Journal:
    def __init__(self, path: str):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    # ---- decisions
    def decision(self, token, symbol, stage, outcome, strategy="", score=None, details=None, ts=None):
        self.db.execute("INSERT INTO decisions(ts,token,symbol,stage,outcome,strategy,score,details) VALUES(?,?,?,?,?,?,?,?)",
                        (ts or time.time(), token, symbol, stage, outcome, strategy, score, json.dumps(details or {})))

    # ---- graveyard
    def bury(self, token, symbol, reasons: list[str], facts: dict, ts=None):
        ts = ts or time.time()
        row = self.db.execute("SELECT reasons, times_rejected FROM graveyard WHERE token=?", (token,)).fetchone()
        if row:
            merged = sorted(set(json.loads(row["reasons"])) | set(reasons))
            self.db.execute("UPDATE graveyard SET last_seen=?, times_rejected=?, reasons=?, facts=? WHERE token=?",
                            (ts, row["times_rejected"] + 1, json.dumps(merged), json.dumps(facts, default=str), token))
        else:
            self.db.execute("INSERT INTO graveyard VALUES(?,?,?,?,?,?,?)",
                            (token, symbol, ts, ts, 1, json.dumps(reasons), json.dumps(facts, default=str)))

    def is_buried(self, token) -> bool:
        return self.db.execute("SELECT 1 FROM graveyard WHERE token=?", (token,)).fetchone() is not None

    def graveyard(self, limit=50):
        return self.db.execute("SELECT * FROM graveyard ORDER BY last_seen DESC LIMIT ?", (limit,)).fetchall()

    # ---- positions & fills
    def open_position(self, p, mode, components, regime) -> int:
        cur = self.db.execute(
            "INSERT INTO positions(token,symbol,strategy,mode,opened_at,entry_price,cost_usd,entry_liquidity,opportunity_score,components,regime) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (p.token_address, p.symbol, p.strategy, mode, p.opened_at, p.entry_price, p.cost_usd, p.entry_liquidity,
             p.opportunity_score, json.dumps(components), regime))
        return cur.lastrowid

    def fill(self, position_id, side, usd_in, usd_out, expected_price, fill_price, impact, fee, source, reason, ts=None):
        self.db.execute("INSERT INTO fills(position_id,ts,side,usd_in,usd_out,expected_price,fill_price,price_impact_pct,fee_usd,quote_source,reason) "
                        "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                        (position_id, ts or time.time(), side, usd_in, usd_out, expected_price, fill_price, impact, fee, source, reason))

    def close_position(self, p, reason, ts=None):
        mfe = (p.peak_price / p.entry_price - 1) * 100
        mae = ((p.trough_price or p.entry_price) / p.entry_price - 1) * 100
        net = p.realized_usd - p.cost_usd - p.fees_usd
        self.db.execute("UPDATE positions SET closed_at=?, proceeds_usd=?, fees_usd=?, net_pnl_usd=?, mfe_pct=?, mae_pct=?, exit_reason=? WHERE id=?",
                        (ts or time.time(), p.realized_usd, p.fees_usd, net, mfe, mae, reason, p.id))
        return net

    def closed_positions(self):
        return self.db.execute("SELECT * FROM positions WHERE closed_at IS NOT NULL ORDER BY closed_at").fetchall()

    def commit(self):
        self.db.commit()
